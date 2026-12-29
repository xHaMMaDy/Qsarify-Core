"""Offline tests with synthetic counts, pinned tables and rejection controls."""

import importlib.util
import itertools
import math
import unittest
from collections import Counter
from copy import deepcopy
from statistics import mean

import audit
from bounds import ZERO, curve_steps, measures, near, rank_limits, removals, stratum_matrix


def brute(steps, deleted):
    # Independent enumeration for a tiny artificial set of tied scores.
    samples = [
        (rank, truth, call)
        for rank, (call, pos, neg) in enumerate(steps)
        for truth in [1] * pos + [0] * neg
    ]
    scores = []
    for removed in itertools.combinations(range(len(samples)), sum(deleted)):
        cells = Counter(2 * samples[j][1] + int(samples[j][2]) for j in removed)
        if tuple(cells[i] for i in range(4)) != deleted:
            continue
        p, n = [
            [rank for i, (rank, truth, _) in enumerate(samples) if i not in removed and truth == label]
            for label in (1, 0)
        ]
        concordance = mean((x < y) + 0.5 * (x == y) for x in p for y in n)
        ap = mean(sum(y <= x for y in p) / sum(y <= x for y in p + n) for x in p)
        scores.append((concordance, ap))
    return [(min(z), max(z)) for z in zip(*scores)]


class Checks(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.q = audit.verify()
        cls.out = audit.population(cls.q)

    def test_dp_all_legal_small_withdrawals(self):
        steps = [(True, 1, 1), (True, 2, 0), (True, 0, 1), (False, 1, 1), (False, 0, 2)]
        for d in itertools.product(range(4), range(3), range(2), range(4)):
            if d[0] + d[1] == 5 or d[2] + d[3] == 4:
                continue
            independent = brute(steps, d)
            actual = list(rank_limits(steps, d).values())
            self.assertEqual(len(independent), 2)
            for pair, expected in zip(actual, independent, strict=True):
                for value, ref in zip(pair, expected, strict=True):
                    self.assertAlmostEqual(value, ref, places=13)

    def test_audit_primary_bounds(self):
        # Bounds computed directly from Q totals and affected stratum capacities.
        endpoints = {
            "AChE": ((23 / 34 + 34 / 79) / 2, (23 / 34 + 35 / 79) / 2),
            "BACE1": ((66 / 72 + 6 / 31) / 2, (71 / 72 + 6 / 31) / 2),
            "MAO-B": ((2 / 11 + 28 / 33) / 2, (2 / 11 + 29 / 33) / 2),
        }
        for target, (lo, hi) in endpoints.items():
            x = self.bound(target, "ALL", "balanced_accuracy")
            self.assertAlmostEqual(x["conditional_low"], lo)
            self.assertAlmostEqual(x["conditional_high"], hi)
            self.assertEqual(x["delta_high"] < 0, target == "AChE")

    def test_real_roc_extrema_by_pair_counts(self):
        # Independent ROC arithmetic over anonymous counts. Within one call
        # class the minimum removes highest positives and lowest negatives.
        # The maximum removes the converse. No case keys or assignments.
        for row in self.out["allocation_counts.csv"]:
            t = row["target"]
            m = self.q["profiles"][t]["external_validation"]["metrics"]
            cm = tuple(itertools.chain.from_iterable(m["confusion_matrix"]))
            steps = curve_steps(m, cm)
            d = tuple(row["hypothetical_removed_" + k] for k in ("tn", "fp", "fn", "tp"))
            low, high = rank_limits(steps, d)["roc_auc"]
            for index, value in enumerate((low, high)):
                blocks = [list(z) for z in steps]
                for j, count in enumerate(d):
                    positive, call = divmod(j, 2)
                    forward = positive != index
                    for z in blocks if forward else reversed(blocks):
                        if z[0] == call:
                            taken = min(z[2 - positive], count)
                            z[2 - positive] -= taken
                            count -= taken
                    self.assertEqual(count, 0)
                pairs = [
                    (a[1] * b[2], (i < j) + 0.5 * (i == j))
                    for i, a in enumerate(blocks)
                    for j, b in enumerate(blocks)
                ]
                self.assertAlmostEqual(sum(n * v for n, v in pairs) / sum(n for n, _ in pairs), value)

    def bound(self, target, panel, metric):
        (r,) = [
            r
            for r in self.out["conditional_bounds.csv"]
            if (r["target"], r["panel"], r["metric"]) == (target, panel, metric)
        ]
        return r

    def test_policy(self):
        self.assertEqual(measures((1, 1, 1, 1))["mcc"], 0)
        self.assertIsNone(measures((1, 0, 1, 0))["mcc"])
        self.assertEqual(measures((1, 0, 1, 0))["f1"], 0)
        self.assertIsNone(measures((1, 0, 1, 0))["precision"])
        self.assertTrue(all(v is None for v in measures(ZERO).values()))
        for m in ("specificity", "balanced_accuracy", "mcc", "roc_auc", "pr_auc"):
            self.assertIsNone(self.bound("VISFATIN", "ALL", m)["conditional_low"])
        self.assertEqual(self.bound("VISFATIN", "ALL", "recall")["conditional_low"], 1)
        self.assertEqual(self.bound("BACE1", "OUT_OF_DOMAIN", "mcc")["conditional_low"], 0)
        self.assertEqual(self.bound("MAO-B", "OUT_OF_DOMAIN", "recall")["conditional_low"], 0)

    def test_pinned_policy_on_synthetic_counts(self):
        # verify() has checked the policy's SHA-256 before this isolated import.
        path = audit.HERE.parent / "P0_13_v1/policy.py"
        spec = importlib.util.spec_from_file_location("offline_policy", path)
        policy = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(policy)
        for cm in itertools.product(range(4), repeat=4):
            truth, calls = [], []
            for index, size in enumerate(cm):
                truth.extend([index // 2] * size)
                calls.extend([index % 2] * size)
            reference = policy.evaluate_binary(truth, calls)["metrics"]
            for key, value in measures(cm).items():
                self.assertEqual(value, reference[key], (cm, key))
            if min(sum(cm[:2]), sum(cm[2:])) > 0:
                ranked = policy.evaluate_binary(truth, calls, [0.8 if c else 0.5 for c in calls])
                tn, fp, fn, tp = cm
                limits = rank_limits([(True, tp, fp), (False, fn, tn)], ZERO)
                for metric, (lo, hi) in limits.items():
                    self.assertEqual(lo, hi)
                    self.assertAlmostEqual(lo, ranked["metrics"][metric], places=13)

    def test_membership(self):
        panels = self.out["panels.csv"]
        self.assertEqual((len(panels), sum(p["historical_panel"] for p in panels)), (20, 18))
        self.assertEqual(sum(p["excluded"] > 0 for p in panels), 6)
        for dim, expected in (("full_n", 309), ("retained_n", 301), ("retained_active", 140)):
            self.assertEqual(sum(p[dim] for p in panels if p["panel"] == "ALL"), expected)
        for p in panels:
            if p["target"] == "AChE" and p["panel"] == "BORDERLINE":
                self.assertEqual(p["excluded"], 0)
                self.assertNotEqual(p["full_share"], p["retained_share"])
        for x in self.out["conditional_bounds.csv"]:
            self.assertIsNone(x["observed_retained"])
            self.assertIsNone(x["confidence_interval"])
            if x["status"] == "unchanged_membership":
                self.assertEqual(x["delta_low"], 0)
                self.assertEqual(x["delta_high"], 0)

    def test_invalid_counts(self):
        with self.assertRaises(ValueError):
            removals((2, 1, 0, 1), 1, 2)
        with self.assertRaises(ValueError):
            rank_limits([(True, 1, 1), (False, 1, 0)], (1, 0, 0, 0))
        with self.assertRaises(ValueError):
            stratum_matrix({"n": 3, "metrics": {"accuracy": 0.5}}, 1, 2)
        m = deepcopy(self.q["profiles"]["AChE"]["external_validation"]["metrics"])
        m["pr_curve"]["recall"][0] = 0.999
        with self.assertRaises(ValueError):
            curve_steps(m, (35, 45, 11, 24))

    def test_order_controls(self):
        mask = audit.rows(audit.C / "mask.csv")
        for t in self.q["profiles"]:
            data = audit.rows(
                audit.R
                / (
                    "results/predictions.csv"
                    if t == "AChE"
                    else f"continuation/{t}/external_predictions.csv"
                )
            )
            group = [r for r in mask if r["target"] == t]
            for malformed in (
                data[::-1],
                data[1:],
                data[1:] + [data[-1]],
                [data[0] | {"probability_active": "NaN"}] + data[1:],
            ):
                with self.assertRaises(ValueError):
                    audit.align(malformed, group)

    def test_keyed_calibration(self):
        gold, frozen, report = audit.benchmark()
        out = audit.calibration(gold, frozen)
        self.assertEqual(len(report["historical_cases.csv"]), 20)
        changes = out["calibration_selection_changes.csv"]
        self.assertTrue(all(not x["shared_gains"] and not x["shared_losses"] for x in changes))
        self.assertEqual(
            [x["case_id"][-3:] for x in changes if x["newly_eligible_selected"]], ["011", "012"]
        )
        self.assertTrue(near(mean(x["eligibility_f1_difference"] for x in changes), 59 / 1050))
        self.assertEqual(
            sum(
                r["test_rows_with_accession_in_train"]
                for r in out["calibration_components.csv"]
                if r["population"] == "reviewed-v1"
            ),
            36,
        )
        with self.assertRaises(ValueError):
            audit.unique([{"case": 1}, {"case": 1}], "case")

    def test_sources_and_coverage(self):
        pops = self.out["publication_coverage.csv"]
        kept = [r for r in pops if r["population"] == "Q_no_fitted_vector_301"]
        self.assertEqual(sum(x["neither_id_groups"] for x in kept), 71)
        self.assertEqual(sum(x["distinct_vectors"] for x in kept), 300)
        self.assertEqual(sum(x["observations"] for x in kept), 303)
        self.assertTrue(math.isclose(71 / 301, 0.2358804, abs_tol=1e-6))


if __name__ == "__main__":
    unittest.main()
