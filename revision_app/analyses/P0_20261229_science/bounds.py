"""Aggregate-only outer bounds. This module accepts no keyed model output."""

from fractions import Fraction
from itertools import product
from math import isclose, sqrt

ZERO = (0, 0, 0, 0)
DOMAINS = ("IN_DOMAIN", "BORDERLINE", "OUT_OF_DOMAIN")


def check(ok, message):
    if not ok:
        raise ValueError(message)


def near(a, b):
    return isclose(a, b, rel_tol=0, abs_tol=1e-12)


def margins(cm):
    tn, fp, fn, tp = cm
    return tn + fp, fn + tp


def measures(cm):
    """P0-13-v1 count formulas in TN, FP, FN, TP order."""
    tn, fp, fn, tp = cm
    neg, pos = margins(cm)
    n = neg + pos
    den = neg * pos * (tn + fn) * (tp + fp)
    return {
        "prevalence": pos / n if n else None,
        "accuracy": (tp + tn) / n if n else None,
        "recall": tp / pos if pos else None,
        "specificity": tn / neg if neg else None,
        "precision": tp / (tp + fp) if tp + fp else None,
        "f1": 2 * tp / (2 * tp + fp + fn) if pos or fp else None,
        "balanced_accuracy": (tp / pos + tn / neg) / 2 if pos and neg else None,
        "mcc": (tp * tn - fp * fn) / sqrt(den) if den else None,
    }


def stratum_matrix(saved, neg, pos):
    if neg + pos == 0:
        check(saved is None, "unexpected empty panel")
        return ZERO
    check(saved["n"] == neg + pos, "stratum denominator")
    candidates = []
    for tn, tp in product(range(neg + 1), range(pos + 1)):
        cm = tn, neg - tn, pos - tp, tp
        m = measures(cm)
        # Ignore unsupported one-class conventions when identifying counts.
        if all(v is None or k == "prevalence" or near(v, saved["metrics"][k]) for k, v in m.items()):
            candidates.append(cm)
    check(len(candidates) == 1, ("ambiguous stratum matrix", candidates))
    return candidates[0]


def removals(cm, drop_neg, drop_pos):
    """Every class-by-call deletion respecting the affected stratum margins."""
    tn, fp, fn, tp = cm
    neg = range(max(0, drop_neg - fp), min(tn, drop_neg) + 1)
    pos = range(max(0, drop_pos - fn), min(tp, drop_pos) + 1)
    choices = [(a, drop_neg - a, drop_pos - b, b) for a, b in product(neg, pos)]
    check(choices and min(drop_neg, drop_pos) >= 0, "impossible deletion")
    return choices


def integer(x):
    check(near(x, round(x)), ("nonintegral count", x))
    return round(x)


def curve_steps(m, cm):
    """Descending cumulative archival PR steps. Never assign a group to a step."""
    neg, pos = margins(cm)
    pr, roc = m["pr_curve"], m["roc_curve"]
    th = pr["thresholds"]
    check(
        len(th) + 1 == len(pr["precision"]) == len(pr["recall"])
        and pr["precision"][-1] == 1
        and pr["recall"][-1] == 0
        and th == sorted(set(th))
        and 0 <= th[0] <= th[-1] <= 1,
        "PR format",
    )
    roc_points = {
        t: (integer(y * pos), integer(x * neg))
        for t, y, x in zip(roc["thresholds"], roc["tpr"], roc["fpr"], strict=True)
    }
    check(roc_points.pop(float("inf")) == (0, 0) and roc_points.keys() <= set(th), "ROC thresholds")
    prev_p = prev_n = 0
    steps = []
    for i in reversed(range(len(th))):
        t, precision = th[i], pr["precision"][i]
        p = integer(pr["recall"][i] * pos)
        if p:
            check(precision > 0, "inconsistent precision")
            n = integer(p / precision) - p
        else:
            # No Active above this cut. Combine adjacent all-negative steps
            # omitted by ROC only while the call is the same on both sides.
            check(precision == 0, "nonzero precision without positives")
            if t not in roc_points:
                check(
                    i > 0 and pr["recall"][i - 1] == 0 and (th[i - 1] > 0.5) == (t > 0.5),
                    "unresolved zero-recall tail",
                )
                continue
            n = roc_points[t][1]
        check(roc_points.get(t, (p, n)) == (p, n), "PR/ROC conflict")
        check(p >= prev_p and n >= prev_n and p + n > prev_p + prev_n, "nonmonotone counts")
        steps.append((t > 0.5, p - prev_p, n - prev_n))
        prev_p, prev_n = p, n
    check((prev_n, prev_p) == (neg, pos), "curve totals")
    check(
        sum(p for call, p, n in steps if call) == cm[3] and sum(n for call, p, n in steps if call) == cm[1],
        "call threshold",
    )
    return steps


def rank_limits(steps, deleted):
    """Exact DP, optimizing each objective separately over tied-block counts.

    State is the cumulative number of removed positives and negatives. At
    fixed state, all paths have the same cumulative remaining class totals.
    Enforce TP and FP withdrawals at the decision boundary, then FN and TN.
    """
    tn, fp, fn, tp = deleted
    total_p = sum(p for _, p, n in steps) - tp - fn
    total_n = sum(n for _, p, n in steps) - fp - tn
    check(min(total_p, total_n) > 0, "ranking needs both classes")
    states = {(0, 0): (0, 0, Fraction(), Fraction())}
    seen_p = seen_n = 0
    for call in (True, False):
        cap_p, cap_n = (tp, fp) if call else (tp + fn, fp + tn)
        for side, p, n in steps:
            if side != call:
                continue
            nxt = {}
            for (dp, dn), (lo, hi, al, ah) in states.items():
                for a, b in product(range(min(p, cap_p - dp) + 1), range(min(n, cap_n - dn) + 1)):
                    keep_p, keep_n = p - a, n - b
                    before = seen_p - dp
                    end = before + keep_p
                    # Twice concordance includes half credit for within-step ties.
                    twice = keep_n * (2 * before + keep_p)
                    ap = Fraction(keep_p * end, end + seen_n - dn + keep_n) if keep_p else 0
                    key = dp + a, dn + b
                    values = lo + twice, hi + twice, al + ap, ah + ap
                    if key in nxt:
                        x, y, u, v = nxt[key]
                        values = (
                            min(x, values[0]),
                            max(y, values[1]),
                            min(u, values[2]),
                            max(v, values[3]),
                        )
                    nxt[key] = values
            states = nxt
            seen_p += p
            seen_n += n
        check((cap_p, cap_n) in states, "unsupported cell withdrawals")
        states = {(cap_p, cap_n): states[cap_p, cap_n]}
    lo, hi, al, ah = next(iter(states.values()))
    scale = 2 * total_p * total_n
    return {"roc_auc": (lo / scale, hi / scale), "pr_auc": (float(al / total_p), float(ah / total_p))}


def envelope(target, external, counts):
    """Inputs are aggregate panels and class counts only, full then retained."""
    strata = external["applicability_domain"]["performance_by_status"]
    matrices = {s: stratum_matrix(strata.get(s), *counts[s][0]) for s in DOMAINS}
    full = tuple(sum(col) for col in zip(*matrices.values()))
    m = external["metrics"]
    actual = m["confusion_matrix"]
    expected = [[full[3]]] if full[:3] == (0, 0, 0) else [list(full[:2]), list(full[2:])]
    check(actual == expected and sum(full) == external["rows"], "target matrix mismatch")
    check(all(v is None or near(m[k], v) for k, v in measures(full).items()), "target metrics")
    for s in DOMAINS:
        check(
            near(sum(matrices[s]) / sum(full), external["applicability_domain"]["coverage"][s]),
            "target coverage",
        )
        if s != "IN_DOMAIN":
            check(counts[s][0] == counts[s][1], "deletion outside in-domain")
    (n, p), (rn, rp) = counts["IN_DOMAIN"]
    options = removals(matrices["IN_DOMAIN"], n - rn, p - rp)
    sizes, bounds, scenarios = [], [], []
    for s, cm in {"ALL": full, **matrices}.items():
        (neg, pos), (kn, kp) = counts[s]
        check(margins(cm) == (neg, pos), "wrong full margin")
        allowed = options if s in ("ALL", "IN_DOMAIN") else [ZERO]
        row = dict(target=target, panel=s)
        sizes.append(
            dict(
                **row,
                full_n=sum(cm),
                active=pos,
                inactive=neg,
                excluded=sum(cm) - kn - kp,
                retained_n=kn + kp,
                retained_active=kp,
                retained_inactive=kn,
                full_share=sum(cm) / sum(full),
                retained_share=(kn + kp) / sum(counts["ALL"][1]),
                full_tn=cm[0],
                full_fp=cm[1],
                full_fn=cm[2],
                full_tp=cm[3],
                feasible_tables=len(allowed),
                historical_panel=bool(sum(cm)),
            )
        )
        baseline = measures(cm)
        scored = {k: [] for k in baseline}
        use_curve = s == "ALL" and pos and neg
        if use_curve:
            steps = curve_steps(m, full)
            for k, (low, high) in rank_limits(steps, ZERO).items():
                check(near(low, high) and near(low, m[k]), ("curve mismatch", target, k))
                baseline[k], scored[k] = m[k], []
        for d in allowed:
            kept = tuple(x - y for x, y in zip(cm, d))
            check(min(kept) >= 0 and margins(kept) == (kn, kp), "retained margins")
            for k, v in measures(kept).items():
                if v is not None:
                    scored[k].append(v)
            if use_curve:
                for k, limits in rank_limits(steps, d).items():
                    scored[k].extend(limits)
            if s == "ALL" and d != ZERO:
                scenarios.append(
                    dict(
                        target=target,
                        hypothetical_removed_tn=d[0],
                        hypothetical_removed_fp=d[1],
                        hypothetical_removed_fn=d[2],
                        hypothetical_removed_tp=d[3],
                        conditional_target_ba=measures(kept)["balanced_accuracy"],
                    )
                )
        for k in (*measures(cm), "roc_auc", "pr_auc"):
            values = scored.get(k, [])
            ref = baseline.get(k)
            check(bool(values) == (ref is not None), ("support change", s, k))
            if k in measures(cm) and values:
                check(len(values) == len(allowed), "mixed support")
            low, high = (min(values), max(values)) if values else (None, None)
            if not sum(cm):
                status = "empty"
            elif not values:
                status = (
                    "no_stratum_curve"
                    if k in ("roc_auc", "pr_auc") and neg and pos
                    else "unsupported_margins"
                )
            elif sum(cm) == kn + kp:
                status = "unchanged_membership"
                check(near(ref, low) and near(ref, high), "unexpected change")
                low = high = ref
            else:
                status = "fixed_by_margins" if low == high else "outer_bounds"
            bounds.append(
                dict(
                    **row,
                    metric=k,
                    status=status,
                    full_policy=ref,
                    conditional_low=low,
                    conditional_high=high,
                    delta_low=low - ref if values else None,
                    delta_high=high - ref if values else None,
                    observed_retained=None,
                    confidence_interval=None,
                )
            )
    return sizes, bounds, scenarios
