// API utility functions
import type { PredictionResult, TrainingTaskStatus } from "@/lib/types"

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
    this.name = "ApiError"
  }
}

export async function fetchWithErrorHandling<T>(url: string, options?: RequestInit): Promise<T> {
  try {
    const response = await fetch(url, options)

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}))
      throw new ApiError(response.status, errorData.error || `HTTP ${response.status}: ${response.statusText}`)
    }

    return await response.json()
  } catch (error) {
    if (error instanceof ApiError) {
      throw error
    }
    throw new ApiError(0, `Network error: ${error instanceof Error ? error.message : "Unknown error"}`)
  }
}

export async function predictCompounds(
  compounds: Array<{ smiles: string; target_protein?: string }>,
  isPlayground = false,
): Promise<PredictionResult[]> {
  const endpoint = isPlayground ? "/api/model-playground/predict" : "/api/predict"

  if (isPlayground) {
    // For playground, we need to send FormData with the model file
    throw new Error("Playground predictions require model file upload")
  }

  return fetchWithErrorHandling<PredictionResult[]>(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(compounds.length === 1 ? compounds[0] : compounds),
  })
}

export async function getTaskStatus(taskId: string): Promise<TrainingTaskStatus> {
  return fetchWithErrorHandling<TrainingTaskStatus>(`/api/training/task-status/${taskId}`)
}

export async function pollTaskStatus(
  taskId: string,
  onUpdate: (status: TrainingTaskStatus) => void,
  interval = 1000,
): Promise<TrainingTaskStatus> {
  return new Promise((resolve, reject) => {
    const poll = async () => {
      try {
        const status = await getTaskStatus(taskId)
        onUpdate(status)

        if (status.status === "completed" || status.status === "failed") {
          resolve(status)
        } else {
          setTimeout(poll, interval)
        }
      } catch (error) {
        reject(error)
      }
    }

    poll()
  })
}
