"""Exercise both trusted artifacts locally and compare their target AD coverage."""

import json
import re
import sys
from collections import Counter
from pathlib import Path
from unittest.mock import patch

import joblib
import numpy as np
import pandas as pd
from rdkit import Chem, RDLogger

HERE = Path(__file__).resolve().parent
BACKEND = HERE.parents[1]
ROOT = BACKEND.parent
sys.path.insert(0, str(BACKEND))

import app as server
from experiments.run_benchmark import prepare_benchmark_frame, sha256_file
from services.applicability_domain import assess_molecule_applicability_domain


def examples():
    constants = (ROOT / "frontend/lib/constants.ts").read_text(encoding="utf-8")
    block = constants.split("alzheimers: [", 1)[1].split("],", 1)[0]
    examples_by_name = dict(re.findall(r'\{ name: "([^"]+)", smiles: "([^"]+)" \}', block))
    if not examples_by_name:
        raise ValueError("No AD Predict examples found in frontend/lib/constants.ts")
    return examples_by_name


def load_and_check(model_path):
    metadata_path = model_path.with_suffix(".metadata.json")
    metadata = json.loads(metadata_path.read_text(encoding="utf-8"))
    assert sha256_file(model_path) == metadata["model"]["sha256"]
    payload = joblib.load(model_path)
    assert payload["feature_metadata"] == metadata["feature_metadata"]
    assert payload["training_metadata"] == metadata["training_metadata"]

    # Validate through the production loader without replacing its fixed file.
    server.loaded_model_data = None
    with patch.object(server.joblib, "load", return_value=payload):
        server.load_model_data()
    assert server.loaded_model_data is payload

    feature_metadata = payload["feature_metadata"]
    targets = server.TARGET_PROTEIN_NAMES_ORDERED
    assert feature_metadata["target_name_order"] == targets
    assert feature_metadata["one_hot_categories"] == [targets]
    assert feature_metadata["target_accession_order"] == server.PROTEIN_IDS_ORDERED
    assert feature_metadata["feature_order"] == ["fingerprints", "one_hot", "descriptors"]
    assert feature_metadata["descriptor_names"] == server.DESCRIPTOR_NAMES
    assert (feature_metadata["fingerprint_type"], feature_metadata["fingerprint_radius"],
            feature_metadata["fingerprint_bits"]) == ("Morgan", 3, 2048)
    assert feature_metadata["feature_count"] == payload["model"].n_features_in_ == 2058
    assert payload["model"].classes_.tolist() == [0, 1]
    assert payload["scaler"].feature_names_in_.tolist() == server.DESCRIPTOR_NAMES
    expected_columns = [
        *(f"fp_{i}" for i in range(2048)),
        *(f"target_name_{target}" for target in targets),
        *server.DESCRIPTOR_NAMES,
    ]
    assert payload["model"].feature_names_in_.tolist() == expected_columns
    molecule = Chem.MolFromSmiles("CCO")
    expected_fp = np.asarray(server.get_fingerprints(molecule, "Morgan", 3, 2048))
    descriptors = pd.DataFrame([server.calculate_descriptors(molecule, server.DESCRIPTOR_NAMES)],
                               columns=server.DESCRIPTOR_NAMES)
    expected_descriptors = payload["scaler"].transform(descriptors)[0]
    for index, target in enumerate(targets):
        feature_row = server.smiles_to_features("CCO", target, molecule=molecule)
        assert feature_row.columns.tolist() == expected_columns
        np.testing.assert_array_equal(feature_row.iloc[0, :2048], expected_fp)
        np.testing.assert_array_equal(feature_row.iloc[0, 2048:2053], np.eye(len(targets))[index])
        np.testing.assert_allclose(feature_row.iloc[0, 2053:], expected_descriptors)
        reference_count = payload["training_metadata"]["training_fingerprint_by_target"][target]["row_count"]
        assert payload["training_fingerprints_by_target"][target].shape == (reference_count, 256)
    return payload


def predict_examples(compounds):
    predictions = {}
    with server.app.test_client() as client:
        for name, smiles in compounds.items():
            response = client.post("/api/predict", json={"smiles": smiles, "target_protein": "All Targets"})
            assert response.status_code == 200, response.get_json()
            rows = response.get_json()
            assert set(server.PROTEIN_MAP) == {row["target_protein"] for row in rows}
            predictions[name] = {}
            for row in rows:
                target = row["target_protein"]
                assert row["prediction"] in ("Active", "Inactive")
                assert row["applicability_domain"]["reference_scope"] == "target_specific"
                assert row["applicability_domain"]["reference_target"] == target
                predictions[name][target] = row
        name, smiles = next(iter(compounds.items()))
        items = [{"smiles": smiles, "target_protein": target} for target in server.TARGET_PROTEIN_NAMES_ORDERED]
        batch = client.post("/api/predict", json=items)
        assert batch.status_code == 200, batch.get_json()
        assert batch.get_json() == [predictions[name][item["target_protein"]] for item in items]
    return predictions


def coverage(panel, artifacts):
    scores = {}
    for target, group in panel.groupby("target_name", sort=True):
        molecules = group["smiles"].map(Chem.MolFromSmiles)
        assert molecules.notna().all()
        by_artifact = {}
        for name, artifact in artifacts.items():
            references = artifact["training_fingerprints_by_target"][target]
            counts = artifact["training_fingerprint_bit_counts_by_target"][target]
            by_artifact[name] = [assess_molecule_applicability_domain(mol, references, counts) for mol in molecules]
        # Report the whole common panel and a common subset without target fingerprint identity.
        distinct = [i for i in range(len(group)) if all(rows[i]["max_similarity"] < 1 for rows in by_artifact.values())]
        scores[target] = {
            "n": len(group),
            "n_without_exact_fingerprint_match_to_either": len(distinct),
            "artifacts": {
                name: {
                    "status_counts": dict(Counter(row["status"] for row in rows)),
                    "exact_fingerprint_matches": sum(row["max_similarity"] == 1 for row in rows),
                    "no_exact_match_status_counts": dict(Counter(rows[i]["status"] for i in distinct)),
                }
                for name, rows in by_artifact.items()
            },
        }
    return scores


def main():
    RDLogger.DisableLog("rdApp.warning")
    paths = {
        # The served path now holds the promoted refit, so the legacy artefact is read from
        # the backup preserved before promotion. Both digests are asserted below.
        "legacy": HERE / "legacy-backup/final_tuned_model.pkl",
        "refit": HERE / "final_tuned_model.pkl",
    }
    compounds = examples()
    artifacts = {}
    predictions = {}
    for name, model_path in paths.items():
        artifacts[name] = load_and_check(model_path)
        predictions[name] = predict_examples(compounds)

    source = ROOT / "experiments/external-sources/bindingdb-2026-08-21/bindingdb_target_validation_article_disjoint.csv"
    panel, _ = prepare_benchmark_frame(pd.read_csv(source, low_memory=False), one_hot_column="target_name")
    evidence = {
        "model_sha256": {name: sha256_file(path) for name, path in paths.items()},
        "panel_sha256": sha256_file(source),
        "examples": predictions,
        "bindingdb_panel_coverage": coverage(panel, artifacts),
    }
    (HERE / "artifact_comparison.json").write_text(json.dumps(evidence, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
