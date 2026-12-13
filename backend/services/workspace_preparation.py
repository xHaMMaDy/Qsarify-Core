"""Deterministic feature preparation for curated workspace datasets."""

from __future__ import annotations

from collections import Counter
from typing import Any, Mapping

from rdkit import Chem
from rdkit.Chem import AllChem, Descriptors, Lipinski, Crippen, rdMolDescriptors

from services.activity_curation import LEGACY_ALIAS_COUNT, finite_pic50
from services.dataset_curation import curate_dataset, regression_response_rows
from services.workspace_training import validate_workspace_source_scaffolds, verified_workspace_scaffold


def prepare_workspace_dataset(records: list[Mapping[str, Any]], *, task_type: str, pooled: bool = False) -> dict[str, Any]:
    if task_type not in {"regression", "classification"}:
        raise ValueError("task_type must be regression or classification")
    if not records:
        raise ValueError("No curated records were supplied")
    input_count = len(records)
    validate_workspace_source_scaffolds(records)
    records, activity_audit = curate_dataset(records)
    prepared = []
    label_counts = Counter()
    excluded = activity_audit["excluded_source_observations"]
    response_field = "pIC50" if task_type == "regression" else "bioactivity_class"
    for row in records:
        if task_type == "regression":
            responses = [
                (value, source)
                for source in regression_response_rows([row])
                if (value := finite_pic50(source.get("pIC50"))) is not None
            ]
        else:
            bioactivity_class = row.get("bioactivity_class")
            responses = [(bioactivity_class, row)] if bioactivity_class in ("Active", "Inactive") else []
        smiles = row.get("curated_smiles") or row.get("smiles")
        molecule = Chem.MolFromSmiles(smiles) if responses and isinstance(smiles, str) else None
        if molecule is None:
            source_count = len(row.get("activity_measurements") or []) + len(row.get("activity_class_evidence") or [])
            excluded += source_count or 1
            continue
        scaffold = verified_workspace_scaffold(molecule, smiles, row.get("scaffold"))
        fp = AllChem.GetMorganFingerprintAsBitVect(molecule, radius=3, nBits=2048)
        target_identity = str(row.get("target_identity") or row.get("target_key") or "")
        features = {
            "features": list(fp),
            "descriptors": {
                "MolWt": float(Descriptors.MolWt(molecule)),
                "MolLogP": float(Crippen.MolLogP(molecule)),
                "NumHDonors": int(Lipinski.NumHDonors(molecule)),
                "NumHAcceptors": int(Lipinski.NumHAcceptors(molecule)),
                "TPSA": float(rdMolDescriptors.CalcTPSA(molecule)),
            },
            "scaffold": scaffold,
            "target_identity": target_identity if pooled else None,
        }
        for response, source in responses:
            prepared.append({**features, response_field: response, "molecule_chembl_id": source.get("molecule_chembl_id")})
            count_key = response if task_type == "regression" else int(response == "Active")
            label_counts[str(count_key)] += 1
    if not prepared:
        raise ValueError("No valid labelled records remain after feature preparation")
    summary = {
        "input_records": input_count,
        "input_observations": activity_audit["input_observations"],
        "prepared_records": len(prepared),
        "excluded_records": excluded,
        "duplicate_groups_collapsed": activity_audit.get("duplicate_groups_collapsed", 0),
        "duplicate_observations_collapsed": activity_audit.get("duplicate_rows_collapsed", 0),
        LEGACY_ALIAS_COUNT: activity_audit[LEGACY_ALIAS_COUNT],
        "task_type": task_type,
        "pooled": bool(pooled),
        "feature_width": 2048 + 5 + (len({item["target_identity"] for item in prepared}) if pooled else 0),
        "scaffold_count": len({item["scaffold"] for item in prepared}),
        "label_counts": dict(label_counts),
        "target_counts": {str(key): int(value) for key, value in Counter(item["target_identity"] for item in prepared if item["target_identity"]).items()},
        "split_strategy": "scaffold_disjoint",
        "fingerprint": {"type": "Morgan", "radius": 3, "bits": 2048},
        "descriptor_names": ["MolWt", "MolLogP", "NumHDonors", "NumHAcceptors", "TPSA"],
    }
    if "conflicting_duplicate_groups" in activity_audit:
        summary["activity_curation"] = activity_audit
    return {"summary": summary, "prepared_records": prepared}
