// Type definitions for the application
export interface PredictionResult {
  smiles: string
  prediction: "Active" | "Inactive"
  confidence: number
  target_protein?: string
  error?: string
}

export interface HistoryItem {
  type: "single" | "batch"
  timestamp: string
  smiles?: string
  target?: string
  result?: PredictionResult
  results?: PredictionResult[]
}

export interface TeamMember {
  name: string
  email: string
  img: string
  placeholder: string
}

export interface ChemblDataPoint {
  compound_chembl_id: string
  canonical_smiles: string
  standard_value: number
  standard_units: string
  assay_description: string
  target_pref_name: string
}

export interface TrainingTaskStatus {
  task_id: string
  status: "pending" | "running" | "completed" | "failed"
  progress?: number
  message?: string
  result?: any
}

export interface ModelMetrics {
  accuracy: number
  precision: number
  recall: number
  f1_score: number
  auc_roc?: number
  confusion_matrix?: number[][]
}

export interface TrainingResult {
  model_path: string
  metrics: ModelMetrics
  feature_importance?: Record<string, number>
  hyperparameters?: Record<string, any>
}

export type ProteinTarget = "MAO-B" | "COX-2" | "VISFATIN" | "BACE1" | "AChE" | "All Targets"

export type FilterType = "all" | "active" | "inactive" | "error"
export type SortType = "default" | "confidence-desc" | "confidence-asc"
