import json
from concurrent.futures import Future
from pathlib import Path

import pytest

from services import target_intelligence as ti


FROZEN_REPORTS = (
    Path(__file__).resolve().parents[2] / "docs/target-intelligence/benchmark_reports.v1-frozen-source.jsonl"
)


def test_frozen_candidates_keep_their_ranks_when_enrichment_order_reverses(monkeypatch):
    with FROZEN_REPORTS.open(encoding="utf-8-sig") as handle:
        stored_targets = next(
            item["report"]["targets"] for item in map(json.loads, handle) if item["case_id"] == "TI-STARTER-001"
        )
    scores = {target["identifiers"]["uniprot"]: target["scores"] for target in stored_targets}
    pending = {}
    completion_orders = []

    class ControlledExecutor:
        def __init__(self, *, max_workers):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *exc):
            pending.clear()

        def submit(self, function, candidate):
            future = Future()
            pending[future] = (function, candidate)
            return future

    def complete_in_order(futures):
        ordered = list(futures)
        if reverse:
            ordered.reverse()
        completion_order = []
        completion_orders.append(completion_order)
        for future in ordered:
            function, candidate = pending.pop(future)
            future.set_result(function(candidate))
            completion_order.append(candidate.uniprot_accession)
            yield future

    monkeypatch.setattr(ti, "ThreadPoolExecutor", ControlledExecutor)
    monkeypatch.setattr(ti, "as_completed", complete_in_order)
    monkeypatch.setattr(ti, "search_uniprot_targets", lambda *args, **kwargs: [
        ti.TargetCandidate(target["canonical_name"], target["identifiers"]["uniprot"], True)
        for target in stored_targets
    ])
    monkeypatch.setattr(ti, "search_uniprot_targets_from_evidence", lambda *args, **kwargs: [])
    monkeypatch.setattr(ti, "enrich_target_with_chembl", lambda candidate: candidate)
    monkeypatch.setattr(ti, "_score_candidate", lambda candidate, weights: scores[candidate.uniprot_accession])

    def run_search():
        report = ti.run_target_intelligence_search("Alzheimer disease targets", source_types=())
        return [(target["rank"], target["identifiers"]["uniprot"], target["scores"]["composite"])
                for target in report["targets"]]

    reverse = False
    forward = run_search()
    reverse = True
    assert run_search() == forward
    assert completion_orders[1] == completion_orders[0][::-1]
    assert [rank for rank, _, _ in forward] == list(range(1, len(stored_targets) + 1))
    assert [(accession, score) for _, accession, score in forward if score == 72.8] == [
        ("P05067", 72.8), ("Q13627", 72.8), ("Q9Y5Z0", 72.8),
    ]
    assert {accession: score for _, accession, score in forward} == {
        accession: score["composite"] for accession, score in scores.items()
    }


def test_rank_key_totally_orders_numeric_ties_and_null_composites():
    entries = [
        (None, "Q12345", 0), (None, "P12345", 1), (27.0, "Q12345", 2),
        (27.0, "P12345", 3), (27.0, "P12345", 4), (30.0, "Q12345", 5),
        (None, "P12345", 6),
    ]
    keys = [ti.candidate_rank_key(*entry) for entry in entries]
    assert len(set(keys)) == len(entries)
    assert sorted(reversed(entries), key=lambda entry: ti.candidate_rank_key(*entry)) == [
        entries[index] for index in (5, 3, 4, 2, 1, 6, 0)
    ]


def test_report_separates_unique_sources_from_scoring_hits(monkeypatch):
    sources = tuple(
        ti.SourceRecord("pubmed", f"PMID:{number}", title="Example kinase inhibitor")
        for number in range(1, 4)
    )
    candidate = ti.TargetCandidate(
        "Example kinase", "P12345", True, chembl_activity_count=27804, chembl_status="ok",
        chembl_activity_status="ok", literature_hits=3,
        supporting_source_ids=[source.stable_id for source in sources],
    )
    monkeypatch.setattr(ti, "search_uniprot_targets", lambda *args, **kwargs: [])
    monkeypatch.setattr(ti, "search_uniprot_targets_from_evidence", lambda *args, **kwargs: [candidate])
    monkeypatch.setattr(ti, "enrich_target_with_chembl", lambda candidate: candidate)

    report = ti.run_target_intelligence_search("Example kinase", source_types=(), additional_sources=sources)
    target = report["targets"][0]
    explanations = target["scores"]["explanations"]
    assert explanations["unique_source_count"] == len(set(target["evidence"])) == 3
    assert explanations["scoring_hits"] == explanations["literature_hits"] == 6
    assert target["scores"]["composite"] == pytest.approx(96.4)
