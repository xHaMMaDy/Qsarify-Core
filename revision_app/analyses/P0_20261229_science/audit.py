"""Read-only by default. --write creates only enumerated local audit artifacts."""

import argparse
import csv
import hashlib
import io
import json
import math
import re
from zipfile import ZipFile
from collections import Counter, defaultdict
from itertools import combinations
from pathlib import Path
from statistics import mean

from bounds import DOMAINS, check, envelope, near

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
A = HERE.parent / "P0_10_replay_v1"
B = HERE.parent / "P0_11_v2"
C = HERE.parent / "P0_12_v1"
R = HERE.parent / "P0_12_reconstruction_v1"
REPS = ROOT / "revision_app/reports"
TI = ROOT / "docs/target-intelligence"
EXPERT = ROOT / "expert-review/target-intelligence-independent-review-2026-09-16"
INPUTS = {}
BLOCKED = "blocked_no_candidate_output"


def read(p):
    return json.loads(p.read_bytes())


def rows(p):
    with p.open(encoding="utf-8-sig", newline="") as stream:
        return list(csv.DictReader(stream))


def lines(p):
    return [json.loads(s) for s in p.read_bytes().splitlines()]


def unique(records, *fields):
    d = {}
    for r in records:
        k = tuple(r[f] for f in fields)
        k = k[0] if len(k) == 1 else k
        check(k not in d, ("duplicate", k))
        d[k] = r
    return d


def pinned(p, expected):
    key = p.resolve().relative_to(ROOT).as_posix()
    if key not in INPUTS:
        with p.open("rb") as source:
            INPUTS[key] = hashlib.file_digest(source, "sha256").hexdigest()
    check(INPUTS[key] == expected, ("hash mismatch", key))


def verify():
    for path, digest in {
        A / "outputs.sha256": "001608f3e2bd22113e03fbd31c1b7c6964ae4daef58dae6482ee000d59d5e48d",
        B / "outputs.sha256": "339da178cd13338ca18e26b9ad3197dac6d31284b19067f323e8a3ad3ace98b1",
        R / "interrupted_sha256.json": "23cb196d273b909db209aed9a34d5b5d083114f5bdcbf975448a9b5f81f7b211",
        R / "continuation_sha256.json": "5bcde842193b28e90a6c0b192d5196f1f2cce359c864854dee20e02b41bf3b04",
        R / "closure/AChE.json": "5d2d914b27aacc34808199610b6ecf04ae8a49c5dddff82078f2f134bcad3c69",
        REPS
        / "P0_10_capture_inventory_REPORT.md": "b6851fe4f5040097129d82586c7d7bd67fa14e867306a7b4c0da34beb7c51668",
        REPS
        / "P0_10_frozen_replay_REVIEW_REPORT.md": "b537f2160e437687ccb2b733ef95a40d8552b9257d9548768384449da0d2a569",
        REPS
        / "P0_11_calibration_v2_fix_REVIEW_REPORT.md": "f1bb452435041961358f450e20b38b43e7ff33ba06237854ee5806ac125b9654",
        REPS
        / "P0_12_13_sensitivity_readiness_fix_REPORT.md": "c342c952c3be4cb2e75b4cd10f15db4978e5f281292609d491b6f044401219f8",
        REPS
        / "P0_12_13_sensitivity_readiness_fix_REVIEW_REPORT.md": "1eadfc935949453cafea432a11af4fa4f376f5d4ddd71c5005e7c0faf81190e9",
    }.items():
        pinned(path, digest)
    for p, base in [(A / "outputs.sha256", ROOT), (B / "outputs.sha256", B), (B / "inputs.sha256", ROOT)]:
        for line in p.read_text(encoding="utf8").splitlines():
            digest, name = line.split("  ", 1)
            pinned(base / name, digest)
    for bundle, count in [("interrupted_sha256.json", 14), ("continuation_sha256.json", 31)]:
        manifest = read(R / bundle)
        check(len(manifest) == count, bundle)
        for name, digest in manifest.items():
            pinned(R / name, digest)  # byte hashes only, including opaque NPZ files
    for name, digest in read(R / "protocol.json")["reviewed_sha256"].items():
        pinned(HERE.parent / name, digest)
    inputs = read(C / "inputs.json")
    check(len(inputs["source_files"]) == 20 and len(inputs["output_sha256"]) == 8, "provenance pins")
    for item in inputs["source_files"].values():
        pinned(ROOT / item["path"], item["sha256"])
    for name, digest in inputs["output_sha256"].items():
        pinned(C / name, digest)
    return read(ROOT / inputs["source_files"]["model_evidence"]["path"])


def flatten(key, data):
    if isinstance(data, dict):
        for k, v in data.items():
            yield from flatten(f"{key}.{k}", v)
    elif isinstance(data, list):
        yield key + ".length", str(len(data))
        for i, v in enumerate(data):
            yield from flatten(f"{key}[{i}]", v)
    else:
        yield key, repr(data)


def comparison(path, expected):
    saved = unique(rows(path), "cell")
    check({k: x["archived"] for k, x in saved.items()} == expected, ("reference", path))
    check(
        all(x["passed"] == "True" and x["archived"] == x["reconstructed"] for x in saved.values()),
        ("comparison failed", path),
    )
    return len(saved)


def align(pred, ledger, external=True):
    check(len(pred) == len(ledger) == len(unique(pred, "group_id")), "prediction count")
    for i, (x, y) in enumerate(zip(pred, ledger, strict=True), 1):
        check(
            x["group_id"] == y["group_id"] and int(x["truth"]) == int(y["class"] == "Active"),
            ("alignment", i),
        )
        if external:
            fields = (
                "target",
                "source_row_id",
                "member_source_row_ids",
                "vector_digest",
                "similarity_stratum",
                "retained_in_sensitivity",
            )
            check(
                all(x[f] == y[f] for f in fields)
                and x["experiment"] == "reconstructed_v1"
                and x["in_full"] == "True"
                and int(x["target_ordinal"]) == i
                and abs(float(x["max_tanimoto_similarity"]) - float(y["max_tanimoto_similarity"])) <= 2e-16,
                ("external order", i),
            )
        p = float(x["probability_active"])
        check(0 <= p <= 1 and int(x["predicted"]) == int(p > 0.5), "invalid call or score")


def reconstruction(t, profile, mask, held):
    """Verify saved comparisons and key order. No selection or scoring by mask."""
    directory = R / "continuation" / t
    saved = read(directory / "receipt.json")
    skip = t == "AChE"
    pred = rows(R / "results/predictions.csv" if skip else directory / "external_predictions.csv")
    align(pred, mask)
    ext = {k: v for k, v in profile["external_validation"].items() if k != "data_audit"}
    external = comparison(directory / "external.csv", dict(flatten(t + ".external", ext)))
    check(saved["external_checks"] == external and saved["failed"] == 0, "external receipt")
    internal = dict(flatten(t + ".held_out", profile["metrics"]))
    importance = profile["mechanistic_interpretation"]["descriptor_feature_importance"]
    desc = dict(flatten(t + ".descriptor_importance", importance))
    if skip:
        check(saved["held_out"] == saved["descriptor_importance"] == "NOT_SAVED", "AChE changed")
        check(
            not (directory / "held_out.csv").exists() and not (directory / "fit.json").exists(),
            "new evidence needs review",
        )
        check(
            len(internal) + len(desc) == read(R / "closure/AChE.json")["missing"] == 2009, "missing cells"
        )
        verified = 0
    else:
        align(rows(directory / "held_out.csv"), held, False)
        fit = read(directory / "fit.json")
        check(
            fit["classes"] == [0, 1]
            and fit["forest_fits_this_resume"] == fit["imputer_fits_this_resume"] == 1
            and fit["descriptor_importance"] == importance,
            "fit receipt",
        )
        verified = comparison(directory / "internal.csv", internal | desc)
        check(verified == saved["internal_checks"], "internal receipt")
    return dict(
        target=t,
        external_keys=len(pred),
        external_cells=external,
        held_keys=len(held),
        held_predictions_saved=0 if skip else len(held),
        internal_cells=verified,
        missing_held_cells=len(internal) if skip else 0,
        missing_importances=len(desc) if skip else 0,
        complete_package=False,
        original_ordered_predictions_authenticated=False,
    )


def article_records(mask):
    training = rows(C / "training_row_inventory.csv")
    external = [x for x in rows(C / "external_row_inventory.csv") if x["final_status"] == "retained"]
    check(len(training) == 43968 and len(external) == 313, "source totals")
    for field in ("normalized_doi", "normalized_pmid"):
        a, b = ({x[field] for x in data if x[field]} for data in (training, external))
        check(not (a & b), "unexpected identifier overlap")

    def missing(x):
        return not (x["normalized_doi"] or x["normalized_pmid"])

    check([sum(map(missing, x)) for x in (training, external)] == [14438, 75], "article counts")
    grouped = defaultdict(list)
    for row in external:
        grouped[row["labelled_group_id"]].append(row)
    check(len(grouped.pop("")) == 2 and set(grouped) == set(unique(mask, "group_id")), "group sources")
    for x in mask:
        members = grouped[x["group_id"]]
        check(
            {s["semantic_row_id"] for s in members} == set(x["member_source_row_ids"].split(";"))
            and all(s["target"] == x["target"] and s["bioactivity_class"] == x["class"] for s in members),
            "article alignment",
        )
    return grouped


def population(q):
    check(
        not any((R / d / "baseline.json").exists() for d in ("results", "continuation", "closure")),
        "new baseline needs review",
    )
    training = rows(C / "training_groups.csv")
    mask = rows(C / "mask.csv")
    check(len(unique(training, "group_id")) == 30733 and len(unique(mask, "group_id")) == 309, "group keys")
    check(len(unique(mask, "target", "source_row_id")) == 309, "source keys")
    check(Counter(x["partition"] for x in training) == {"train": 24536, "held_out": 6197}, "partitions")
    fitted = defaultdict(list)
    for x in training:
        if x["partition"] == "train":
            fitted[x["target"], x["vector_digest"]].append(x)
    pairs = unique(rows(C / "collisions.csv"), "external_group_id", "fitted_group_id")
    found = set()
    for x in mask:
        hits = fitted[x["target"], x["vector_digest"]]
        similarity = float(x["max_tanimoto_similarity"])
        domain = DOMAINS[0 if similarity >= 0.5 else 1 if similarity >= 0.3 else 2]
        check(
            0 <= similarity <= 1
            and domain == x["similarity_stratum"]
            and len(hits) == int(x["matching_count"])
            and x["same_target_fitted_vector"] == str(bool(hits))
            and x["retained_in_sensitivity"] == str(not hits),
            "mask mismatch",
        )
        for hit in hits:
            k = x["group_id"], hit["group_id"]
            z = pairs[k]
            check(
                z["vector_digest"] == x["vector_digest"]
                and z["external_class"] == x["class"]
                and z["fitted_class"] == hit["class"]
                and z["external_source_row_id"] == x["source_row_id"]
                and z["fitted_target"] == z["target"] == x["target"],
                "collision pair",
            )
            found.add(k)
    check(len(found) == 12 and found == pairs.keys() and len({i for i, j in found}) == 8, "pairs")
    article = article_records(mask)
    sizes, bounds, scenarios, receipts, provenance = [], [], [], [], []
    denom = unique(rows(C / "denominators.csv"), "target", "population_id")
    check(len(denom) == 10, "denominator rows")
    for t in read(R / "protocol.json")["targets"]:
        profile = q["profiles"][t]
        held = [x for x in training if x["target"] == t and x["partition"] == "held_out"]
        full = [x for x in mask if x["target"] == t]
        kept = [x for x in full if x["retained_in_sensitivity"] == "True"]
        check(
            len(held) == profile["test_rows"]
            and profile["feature_count"] == 2053
            and sum(x["target"] == t and x["partition"] == "train" for x in training)
            == profile["train_rows"],
            "partition reference",
        )
        receipts.append(reconstruction(t, profile, full, held))
        counts = defaultdict(list)
        for name, group in [("Q_full_309", full), ("Q_no_fitted_vector_301", kept)]:
            ref = denom[t, name]
            check(int(ref["removed_n"]) == len(full) - len(group), "removed")
            for s in ("ALL", *DOMAINS):
                block = [x for x in group if s == "ALL" or x["similarity_stratum"] == s]
                prefix = "" if s == "ALL" else s.lower() + "_"
                nn, pp = (sum(x["class"] == label for x in block) for label in ("Inactive", "Active"))
                check(
                    (len(block), nn, pp) == tuple(int(ref[prefix + f]) for f in ("n", "inactive", "active"))
                    and nn + pp == len(block),
                    "denominator",
                )
                counts[s].append((nn, pp))
            members = [article[x["group_id"]] for x in group]
            info = dict(target=t, population=name, groups=len(group), observations=sum(map(len, members)))
            for field in ("normalized_doi", "normalized_pmid"):
                docs = [{x[field] for x in m if x[field]} for m in members]
                unique_ids = Counter(k for ids in docs for k in ids)
                info[field + "_missing_groups"] = sum(not ids for ids in docs)
                info[field + "_distinct"] = len(unique_ids)
                info[field + "_max_groups_per_id"] = max(unique_ids.values(), default=0)
            info["neither_id_groups"] = sum(
                not any(x["normalized_doi"] or x["normalized_pmid"] for x in m) for m in members
            )
            info["distinct_vectors"] = len({x["vector_digest"] for x in group})
            provenance.append(info)
        # Only historical counts enter the mathematical bounds.
        s, b, h = envelope(t, profile["external_validation"], counts)
        sizes.extend(s)
        bounds.extend(b)
        scenarios.extend(h)
    check(sum(x["internal_cells"] + x["external_cells"] for x in receipts) == 8929, "cell totals")
    return {
        "panels.csv": sizes,
        "conditional_bounds.csv": bounds,
        "allocation_counts.csv": scenarios,
        "baseline_audit.csv": receipts,
        "publication_coverage.csv": provenance,
    }


def per_case(selected, gold, n):
    hits = len(selected & gold)
    return dict(
        selected_count=len(selected),
        hit_count=hits,
        selective_f1=2 * hits / (len(selected) + len(gold)),
        coverage=len(selected) / n,
    )


def benchmark():
    archive = A / "archive"
    cases = unique(rows(archive / "benchmark_cases.v1-frozen.csv"), "case_id")
    refs = unique(rows(archive / "benchmark_cases.v1-frozen-gold.csv"), "case_id")
    sources = unique(lines(archive / "frozen_source_snapshots.v1.jsonl"), "case_id")
    reports = unique(lines(archive / "benchmark_reports.v1-frozen-source.jsonl"), "case_id")
    manifest = read(A / "input_manifest.json")["cases"]
    runs = unique(lines(A / "runs.jsonl"), "case_id", "population")
    blocked = [unique(lines(p / "candidates/corrected-09-10.jsonl"), "case_id") for p in (A, B)]
    metrics = read(archive / "benchmark_metrics.v1-frozen-source.json")
    saved_cases = unique(metrics["per_case"], "case_id")
    guarded = unique(rows(B / "results/archived-guarded-rule.csv"), "case_id")
    check(
        len(cases) == 20
        and len(runs) == 40
        and all(x.keys() == cases.keys() for x in (refs, sources, reports, manifest, guarded, *blocked)),
        "cases",
    )
    frozen = unique(lines(B / "candidates/frozen-archive.jsonl"), "case_id", "uniprot_accession")
    gold, detail, all_ids = {}, [], set()
    for cid, row in cases.items():
        text = manifest[cid]
        block = runs[cid, "v8-preflight"]
        check(
            runs[cid, "historical-readback"]["original_producer_sha256"] is None
            and text["provider_snapshots"] is None
            and text["verified_identities"] is None
            and text["approved_aliases"] is None
            and text["unresolved_dependencies"] == list("QHUTAL")
            and block["status"] == BLOCKED
            and block["report_sha256"] is None
            and all(
                x[cid]["status"] == BLOCKED
                and x[cid]["candidate_count"] is None
                and x[cid]["label_coverage"] is None
                for x in blocked
            ),
            "check for new replay evidence",
        )
        ref = gold[cid] = {z.strip() for z in refs[cid]["uniprot_accession"].split(";")}
        report = reports[cid]["report"]
        check(
            ref == set(row["expected_uniprot_accessions"].split("|"))
            and report["query"]["question"]
            == sources[cid]["question"]
            == row["question"]
            == text["question"],
            ("question or gold", cid),
        )
        source = unique(sources[cid]["sources"], "stable_id")
        provenance = unique(report["provenance"]["sources"], "stable_id")
        ids = {"PMID:" + s.strip() for s in refs[cid]["evidence_source_ids"].split(";")}
        check(source.keys() == provenance.keys() == ids, ("source IDs", cid))
        for sid, src in source.items():
            check(
                all(
                    src[k] and src[k] == provenance[sid][k] for k in ("title", "abstract_or_excerpt", "url")
                )
                and provenance[sid]["source_snapshot_hash"] is None
                and provenance[sid]["retrieved_at"] is None,
                ("source", cid, sid),
            )
        all_ids.update(ids)
        targets = report["targets"]
        acc = [t["identifiers"]["uniprot"] for t in targets]
        n = len(acc)
        check(0 < n == len(set(acc)) <= 10, "rank cardinality")
        selected = set()
        for i, t in enumerate(targets, 1):
            x = frozen[cid, acc[i - 1]]
            scores = t["scores"]
            check(
                x["rank"] == t["rank"] == i
                and x["guarded_status"] == t["normalization"]["status"]
                and x["literature_hits"] == scores["explanations"]["literature_hits"]
                and all(
                    x[key] == scores[key]
                    for key in ("biological_relevance", "evidence_quality", "qsar_readiness")
                )
                and set(t["evidence"]) <= ids,
                ("frozen evidence", cid, i),
            )
            if x["guarded_status"] == "canonical_candidate":
                selected.add(acc[i - 1])
        check(selected == set(filter(None, guarded[cid]["selected_accessions"].split("|"))), "guarded")
        hit_ranks = [i for i, u in enumerate(acc, 1) if u in ref]

        def gain(ranks):
            return sum(1 / math.log2(i + 1) for i in ranks)

        sel = per_case(selected, ref, n)
        detail.append(
            dict(
                case_id=cid,
                returned=n,
                gold=len(ref),
                recovered=len(hit_ranks),
                source_occurrences=len(ids),
                candidate_source_links=sum(len(t["evidence"]) for t in targets),
                no_link=sum(not t["evidence"] for t in targets),
                reported_hits_exceed_links=sum(
                    t["scores"]["explanations"]["literature_hits"] > len(t["evidence"]) for t in targets
                ),
                canonical=len(selected),
                canonical_hits=sel["hit_count"],
                precision_at_1=int(acc[0] in ref),
                precision_at_5=len(set(acc[:5]) & ref) / min(n, 5),
                recall_at_10=len(hit_ranks) / len(ref),
                mean_reciprocal_rank=1 / hit_ranks[0] if hit_ranks else 0,
                ndcg_at_10=gain(hit_ranks) / gain(range(1, min(10, len(ref)) + 1)),
                normalization_f1=2 * len(hit_ranks) / (n + len(ref)),
                selective_normalization_f1=sel["selective_f1"],
                selective_normalization_coverage=sel["coverage"],
                citation_correctness=len(ids & provenance.keys()) / len(provenance),
                corrected_status=BLOCKED,
                corrected_candidates=None,
                corrected_support=None,
            )
        )
        old = saved_cases[cid]
        ref_values = [
            old["ranking"]["at_1"]["precision_at_k"],
            old["ranking"]["at_5"]["precision_at_k"],
            old["ranking"]["at_10"]["recall_at_k"],
            old["ranking"]["at_10"]["reciprocal_rank"],
            old["ranking"]["at_10"]["ndcg_at_k"],
            old["normalization"]["f1"],
            old["selective_normalization"]["f1"],
            old["selective_coverage"],
            old["citations"]["correctness"],
        ]
        names = (
            "precision_at_1",
            "precision_at_5",
            "recall_at_10",
            "mean_reciprocal_rank",
            "ndcg_at_10",
            "normalization_f1",
            "selective_normalization_f1",
            "selective_normalization_coverage",
            "citation_correctness",
        )
        check(
            all(near(detail[-1][name], v) for name, v in zip(names, ref_values, strict=True)),
            ("saved case metric", cid),
        )
    check(len(all_ids) == 28 and len(frozen) == sum(x["returned"] for x in detail) == 188, "case totals")
    summary = {k: mean(x[k] for x in detail) for k in metrics["metrics"]}
    check(len(summary) == 9 and all(near(v, metrics["metrics"][k]) for k, v in summary.items()), summary)
    return gold, frozen, {"historical_cases.csv": detail, "historical_metrics.json": summary}


def components(populations, gold, protocol):
    features = protocol["features"]
    tags = defaultdict(set)
    owners = {}
    for population in populations:
        for (case, acc), v in population.items():
            check(protocol["grouping"]["explicit_pairs"][case] == v["pair_id"], "pair")
            tags[case].update(
                [("d", v["disease_group"]), ("p", v["pair_id"]), ("x", acc, *(v[f] for f in features))]
            )
    edges = {(i, j) for i, j in combinations(sorted(gold), 2) if tags[i] & tags[j]}
    check(edges == set(unique(rows(B / "partitions/edges.csv"), "left_case_id", "right_case_id")), "edges")
    sharing = []
    for fold in lines(B / "partitions/folds.jsonl"):
        test, train = set(fold["held_out_case_ids"]), set(fold["train_case_ids"])
        check(train == gold.keys() - test and not test & owners.keys() and test <= gold.keys(), "fold")
        group = {min(test)}
        while True:
            more = {i for i in gold if any(tags[i] & tags[j] for j in group)}
            if more == group:
                break
            group = more
        check(test == group and fold["fold_id"] == "component:" + ",".join(sorted(test)), "component")
        common = set.union(*(tags[c] for c in test)) & set.union(*(tags[c] for c in train))
        check(not common, "held-out intersection")
        owners.update(dict.fromkeys(group, fold["fold_id"]))
        for pop in populations:
            left = {u for case, u in pop if case in train}
            right = {u for case, u in pop if case in test}
            sharing.append(
                dict(
                    component=fold["fold_id"],
                    population=next(iter(pop.values()))["population_id"],
                    test_cases=len(test),
                    train_cases=len(train),
                    shared_exact_profiles=0,
                    test_accessions=len(right),
                    shared_accessions=len(left & right),
                    test_rows_with_accession_in_train=sum(c in test and u in left for c, u in pop),
                )
            )
    check(len(sharing) == 16 and owners.keys() == gold.keys(), "components")
    return owners, sharing


def calibration(gold, frozen):
    fields = ("case_id", "uniprot_accession")
    reviewed = unique(lines(B / "candidates/reviewed-v1.jsonl"), *fields)
    raw = unique(rows(EXPERT / "candidate_role_review_set.v1.reviewed.csv"), *fields)
    expanded = unique(rows(EXPERT / "candidate_role_review_set.v3.expanded-800.reviewed.csv"), *fields)
    scores = unique(read(TI / "role_calibration_heldout_2026-09-23.json")["ranking"], "case_id", "uniprot")
    check(raw.keys() == reviewed.keys() == scores.keys() and len(raw) == 188, "review join")
    protocol = read(B / "protocol.json")
    features = protocol["features"]
    for k, v in reviewed.items():
        x = raw[k]
        check(
            x["reviewed_role"] == v["reviewed_role"] == scores[k]["reviewed_role"]
            and x["evidence_role_suggested"] == v["evidence_role_suggested"]
            and int(x["source_evidence_count"]) == v["literature_hits"]
            and all(
                float(x[f]) == v[f]
                for f in ("rank", "biological_relevance", "evidence_quality", "qsar_readiness")
            ),
            ("review", k),
        )
    profiles = Counter((u, *(v[f] for f in features), v["reviewed_role"]) for (c, u), v in reviewed.items())
    check(Counter(profiles.values()) == {1: 93, 2: 46, 3: 1}, "repeated profiles")
    shared = reviewed.keys() & frozen.keys()
    new = frozen.keys() - shared
    check(len(shared) == 183 and len(new) == 5 and all(u in gold[c] for c, u in new), "join")
    owners, sharing = components([reviewed, frozen], gold, protocol)
    exceptions = []
    for k in sorted(reviewed.keys() | frozen.keys()):
        x, y = reviewed.get(k), frozen.get(k)
        if y:
            check(
                y["reviewed_role"] == (raw if x else expanded)[k]["reviewed_role"]
                and y["label_origin"] == ("v1" if x else "expanded-v3"),
                "review lineage",
            )
        if x and y:
            check(all(x[f] == y[f] for f in features if f != "rank"), "unexpected feature difference")
            if x["rank"] == y["rank"]:
                continue
        exceptions.append(
            dict(
                case_id=k[0],
                accession=k[1],
                in_reference=k[1] in gold[k[0]],
                reviewed_rank=x and x["rank"],
                archived_rank=y and y["rank"],
                status=("rank_only" if x and y else "reviewed_only" if x else "frozen_only"),
                historical_null_reason=None if x else "missing_v1_candidate_key",
            )
        )
    check(len(exceptions) == 28, "rank changes")
    pred = defaultdict(list)
    for x in lines(B / "results/predictions.jsonl"):
        pred[x["analysis_id"]].append(x)
    cases = unique(rows(B / "results/per-case.csv"), "analysis_id", "case_id")
    check(len(pred) == 5 and len(cases) == 100, "analyses")
    summary, selections = [], {}
    for name, predictions in pred.items():
        pop = reviewed if name.startswith("reviewed-") else frozen
        by_key = unique(predictions, *fields)
        check(by_key.keys() == pop.keys(), ("candidate keys", name))
        selected, abstain = defaultdict(set), Counter()
        for k, rec in by_key.items():
            c, u = k
            check(
                rec["population_id"] == pop[k]["population_id"]
                and rec["feature_hash"] == pop[k]["feature_hash"],
                "candidate source",
            )
            p = rec["probability"]
            if name == "historical":
                check(
                    p == (scores[k]["probability"] if k in shared else None)
                    and rec["scoring_rank"] == (reviewed[k]["rank"] if k in shared else None),
                    "historical score",
                )
            else:
                check(rec["component_id"] == rec["fold_id"] == owners[c], "fold linkage")
            if p is None:
                check(
                    k in new
                    and name in ("historical", "frozen-v1-only")
                    and rec["abstention_reason"]
                    == ("missing_v1_candidate_key" if name == "historical" else "no_v1_label"),
                    "unexpected null",
                )
                abstain[c] += 1
            else:
                check(0 <= p <= 1 and rec["abstention_reason"] is None, "probability")
                if p >= protocol["threshold"]:
                    selected[c].add(u)
        selections[name] = selected
        check(sum(abstain.values()) == (5 if name in ("historical", "frozen-v1-only") else 0), "null total")
        results = []
        for c, ref in gold.items():
            n = sum(cid == c for cid, u in pop)
            per = per_case(selected[c], ref, n)
            per.update(
                candidate_count=n,
                gold_count=len(ref),
                scored_count=n - abstain[c],
                abstained_count=abstain[c],
                below_threshold_count=n - abstain[c] - len(selected[c]),
            )
            check(all(near(v, float(cases[name, c][k])) for k, v in per.items()), ("case", c, name))
            results.append(per)
        point = {k: sum(x[k] for x in results) for k in results[0] if k.endswith("_count")}
        for k in ("selective_f1", "coverage"):
            vals = [x[k] for x in results]
            point["mean_" + k], point["min_" + k], point["max_" + k] = mean(vals), min(vals), max(vals)
        summary.append(dict(analysis=name, **point))
    detail = []
    for c, ref in gold.items():
        n = sum(cid == c for cid, u in frozen)
        v1, aligned = (selections[name][c] for name in ("frozen-v1-only", "frozen-aligned"))
        common = aligned - {u for cid, u in new if cid == c}
        baseline, restricted, final = [per_case(x, ref, n) for x in (v1, common, aligned)]
        detail.append(
            dict(
                case_id=c,
                shared_gains="|".join(sorted(common - v1)),
                shared_losses="|".join(sorted(v1 - common)),
                newly_eligible_selected="|".join(sorted(aligned - common)),
                newly_eligible_unselected="|".join(
                    sorted(u for cid, u in new if cid == c and u not in aligned)
                ),
                shared_score_f1_difference=restricted["selective_f1"] - baseline["selective_f1"],
                eligibility_f1_difference=final["selective_f1"] - restricted["selective_f1"],
                shared_score_coverage_difference=restricted["coverage"] - baseline["coverage"],
                eligibility_coverage_difference=final["coverage"] - restricted["coverage"],
            )
        )
    for row in rows(B / "results/paired-deltas.csv"):
        first, second = [
            next(x for x in summary if x["analysis"] == row[k]) for k in ("analysis_id", "paired_with")
        ]
        for k in ("mean_selective_f1", "mean_coverage"):
            check(near(first[k] - second[k], float(row[k + "_delta"])), "paired contrast")
    return {
        "calibration_summary.csv": summary,
        "calibration_exceptions.csv": exceptions,
        "calibration_components.csv": sharing,
        "calibration_selection_changes.csv": detail,
    }


MARKERS = re.compile(
    rb'"(?:primaryAccession|uniProtkbId|numFound|page_meta|target_components|'
    rb'response_sha256|provider_snapshots|probability_active|y_pred|y_score)"\s*:'
    rb"|(?:^|,)(?:probability_active|y_pred|y_score|prediction|predicted_class)(?:,|$)",
    re.I | re.M,
)
NAMES = re.compile(
    r"(?i)(?:uniprot|hgnc|chembl|provider).*(?:capture|raw_response|payload|lookup)"
    r"|(?:capture|response|payload).*(?:uniprot|hgnc|chembl|provider)"
    r"|(?:external_predictions|held_out\.csv|baseline\.json|predictions\.csv|"
    r"provider_snapshots|frozen_source_snapshots|benchmark_reports\.v1-frozen-source\.jsonl"
    r"|target_model_evidence\.json|ach[e].*(?:holdout|importance|held.out|prediction))"
)
OMIT = re.compile(
    r"(?i)(?:secret|credential|token|auth\.|\.env|password|private|uploads|runtime|"
    r"node_modules|__pycache__|\.venv|[/\\]\.[^/\\]+[/\\])"
)


def inventory():
    release = ROOT / "release"
    paper = ROOT / "Paper/Journal Submissions"
    journal = paper / "Journal of Cheminformatics"
    roots = [
        TI,
        EXPERT,
        ROOT / "backend/experiments/b1-activity-qualifiers/bindingdb",
        ROOT / "experiments/case-study-2026-08-21/oecd-validation",
        ROOT / "Paper/General Paper/v10_package_snapshot/benchmark",
        *journal.glob("*/evidence/benchmark"),
        *release.glob("paper-submission*/benchmark"),
    ]
    archives = [
        *release.glob("*paper*.zip"),
        *paper.glob("*Software_Article*.zip"),
        *journal.glob("*Software_Article*.zip"),
        *(ROOT / "expert-review").glob("*.zip"),
        *(ROOT / "Paper/General Paper/archives").glob("*paper*.zip"),
    ]
    output = {
        "text_roots": {},
        "text_field_hits": [],
        "named_candidates": [],
        "identical_snapshots": [],
        "identical_report_copies": [],
        "zip_names_only": {},
    }
    manifest = read(C / "inputs.json")
    check(
        manifest["source_files"]["model_evidence"]["sha256"]
        == read(R / "protocol.json")["git_backend_sha256"][
            "experiments/b1-activity-qualifiers/bindingdb/target_model_evidence.json"
        ],
        "Q source",
    )
    for root in sorted(roots):
        check(root.is_dir(), str(root))
        scanned = 0
        for p in sorted(root.rglob("*")):
            name = p.relative_to(ROOT).as_posix()
            if OMIT.search(name) or not p.is_file():
                continue
            if NAMES.search(p.name):
                output["named_candidates"].append(name)
            if p.suffix.lower() not in (".json", ".jsonl", ".csv", ".tsv", ".ndjson"):
                continue
            check(p.stat().st_size <= 40 * 1024 * 1024, ("review oversized file", name))
            scanned += 1
            content = p.read_bytes()
            output.setdefault("scanned_sha256", {})[name] = hashlib.sha256(content).hexdigest()
            if MARKERS.search(content):
                output["text_field_hits"].append(name)
            if p.name in ("frozen_source_snapshots.v1.jsonl", "benchmark_reports.v1-frozen-source.jsonl"):
                expected = read(B / "protocol.json")["source_hashes"]["docs/target-intelligence/" + p.name]
                pinned(p, expected)
                dest = "identical_snapshots" if p.name.startswith("frozen") else "identical_report_copies"
                output[dest].append(name)
        output["text_roots"][root.relative_to(ROOT).as_posix()] = scanned
    for p in (A / "archive").glob("*.jsonl"):
        if p.name.startswith("frozen_source_snapshots") or p.name.startswith("benchmark_reports."):
            key = "identical_snapshots" if p.name.startswith("frozen") else "identical_report_copies"
            pinned(p, read(B / "protocol.json")["source_hashes"]["docs/target-intelligence/" + p.name])
            output[key].append(p.relative_to(ROOT).as_posix())
    for p in sorted(archives):
        with ZipFile(p) as z:
            output["zip_names_only"][p.relative_to(ROOT).as_posix()] = sorted(
                k for k in z.namelist() if not OMIT.search(k) and NAMES.search(Path(k).name)
            )
    return output


def serialize(name, value):
    if name.endswith(".json"):
        return (json.dumps(value, sort_keys=True, indent=2, allow_nan=False) + "\n").encode()
    stream = io.StringIO(newline="")
    writer = csv.DictWriter(stream, fieldnames=list(value[0]), lineterminator="\n")
    writer.writeheader()
    writer.writerows(value)
    return stream.getvalue().encode()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    q = verify()
    output = population(q)
    gold, frozen, result = benchmark()
    output.update(result)
    output.update(calibration(gold, frozen))
    output["archive_inventory.json"] = inventory()
    output["inputs.sha256"] = "".join(f"{v}  {k}\n" for k, v in sorted(INPUTS.items()))
    bundle = {k: serialize(k, v) if k != "inputs.sha256" else v.encode() for k, v in output.items()}
    contents = bundle | {
        name: (HERE / name).read_bytes()
        for name in ("audit.py", "bounds.py", "scope.md", "test_evidence.py")
    }
    bundle["outputs.sha256"] = "".join(
        f"{hashlib.sha256(v).hexdigest()}  {k}\n" for k, v in sorted(contents.items())
    ).encode()
    for name, data in bundle.items():
        path = HERE / name
        check(path.resolve().parent == HERE and not path.is_symlink(), "unexpected output path")
        if args.write:
            path.write_bytes(data)
        check(path.read_bytes() == data, ("different saved output", name))
    print(
        f"{len(INPUTS)} input digests and {len(bundle)} artifacts verified. "
        "No corrected replay or observed retained performance."
    )


if __name__ == "__main__":
    main()
