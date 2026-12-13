interface ProcessedSettings {
  version: number
  missing_strategy: "mean" | "median" | "drop" | "zero"
  use_resampling: boolean
}

// Both fit routes use the policy returned alongside the processed matrix.
export function fitOptions(dataId: string | null, settings: ProcessedSettings | undefined, testSize: number) {
  if (!dataId || settings?.version !== 1 || typeof settings.use_resampling !== "boolean" ||
      !["mean", "median", "drop", "zero"].includes(settings.missing_strategy)) return null
  return {
    data_id: dataId,
    test_size: testSize,
    physchem: { missing_strategy: settings.missing_strategy },
    use_resampling: settings.use_resampling,
  }
}

interface FittedSettings {
  imputer_strategy: string
  resampling: boolean
  k_neighbors: number | null
  train_retained: number
  train_dropped: number
  train_after_sampling: number
  test_retained: number
  test_dropped: number
  cv_folds?: number
}

export function describeFit(policy?: FittedSettings) {
  if (policy?.train_retained == null) return "Fitted preprocessing details were not recorded."
  const missing = policy.imputer_strategy === "drop"
    ? "Incomplete rows were excluded. Predictions require complete rows."
    : `Missing values used ${policy.imputer_strategy} imputation.`
  const sampling = policy.resampling
    ? `SMOTE-Tomek used ${policy.k_neighbors} neighbors and left ${policy.train_after_sampling} training rows.`
    : "SMOTE-Tomek was off."
  const scope = policy.cv_folds ? ` Fitted separately in ${policy.cv_folds} folds, then refitted on the training set.` : ""
  return `${missing} Training retained ${policy.train_retained} rows and dropped ${policy.train_dropped}. ` +
    `Testing retained ${policy.test_retained} rows and dropped ${policy.test_dropped}. ${sampling}${scope}`
}
