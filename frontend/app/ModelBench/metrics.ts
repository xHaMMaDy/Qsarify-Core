export function formatMetric(value: number | null | undefined, percent = false) {
  if (typeof value !== "number" || !Number.isFinite(value)) return "N/A"
  return percent ? `${(value * 100).toFixed(1)}%` : value.toFixed(3)
}

export function highestMetric(values: Array<number | null | undefined>) {
  const scores = values.filter((v): v is number => typeof v === "number" && Number.isFinite(v))
  return scores.length ? Math.max(...scores) : null
}

const explanations: Record<string, string> = {
  CONSTANT_PREDICTIONS: "the model predicted only one class",
  NO_PREDICTED_ACTIVE: "the model predicted no Active rows",
  NO_PREDICTED_INACTIVE: "the model predicted no Inactive rows",
  MISSING_PROBABILITIES: "the model supplied no probabilities",
}

export function tuningFailureDetails(failures?: { index: number; reason: string }[]) {
  if (!Array.isArray(failures) || !failures.length) return ""
  const reasons: Record<string, string> = {
    CV_FIT_FAILED: "fitting failed in every fold",
    INSUFFICIENT_NEIGHBORS: "too few training rows for the requested neighbors",
    NONFINITE_CV_SCORE: "a fold or the mean had no finite score",
  }
  return failures.map(({ index, reason }) =>
    `Candidate ${index + 1} (grid index ${index}) — ${reasons[reason] ?? "evaluation failed"}.`
  ).join(" ")
}

export function metricNotes(result: {
  panel_status?: string
  metric_reasons?: Record<string, string>
  failed_candidates?: unknown[]
}) {
  const notes = []
  if (result.panel_status === "SINGLETON_MINORITY") {
    notes.push("Only one test row represents the minority class.")
  }
  if (result.failed_candidates?.length) {
    const count = result.failed_candidates.length
    notes.push(`Excluded ${count} failed parameter ${count === 1 ? "set" : "sets"} from tuning.`)
  }
  for (const reason of new Set(Object.values(result.metric_reasons ?? {}))) {
    const labels = Object.entries(result.metric_reasons ?? {})
      .filter(([key, code]) => code === reason && !key.includes("."))
      .map(([key]) => ({ mcc: "MCC", roc_auc: "ROC AUC", pr_auc: "Average precision" }[key] ?? key))
    if (reason.startsWith("NO_PREDICTED_")) {
      notes.push(`Precision for the missing class and both averages is unavailable because ${explanations[reason]}.`)
      continue
    }
    if (labels.length) notes.push(`${labels.join(", ")} unavailable because ${explanations[reason] ?? reason}.`)
  }
  return notes.join(" ")
}
