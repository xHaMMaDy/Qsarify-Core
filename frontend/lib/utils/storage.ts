// Local storage utilities
import type { HistoryItem } from "@/lib/types"

const STORAGE_KEYS = {
  PREDICTION_HISTORY: "qsarPredictionHistory",
  PLAYGROUND_HISTORY: "qsarPlaygroundHistory",
  PKL_LOADED: "pklLoaded",
  USER_PREFERENCES: "qsarUserPreferences",
} as const

export function getHistory(type: "prediction" | "playground" = "prediction"): HistoryItem[] {
  if (typeof window === "undefined") return []

  const key = type === "prediction" ? STORAGE_KEYS.PREDICTION_HISTORY : STORAGE_KEYS.PLAYGROUND_HISTORY
  const stored = localStorage.getItem(key)
  return stored ? JSON.parse(stored) : []
}

export function saveHistory(history: HistoryItem[], type: "prediction" | "playground" = "prediction"): void {
  if (typeof window === "undefined") return

  const key = type === "prediction" ? STORAGE_KEYS.PREDICTION_HISTORY : STORAGE_KEYS.PLAYGROUND_HISTORY
  localStorage.setItem(key, JSON.stringify(history))
}

export function addToHistory(item: HistoryItem, type: "prediction" | "playground" = "prediction"): void {
  const history = getHistory(type)
  history.unshift(item)

  // Keep only the last 50 items
  if (history.length > 50) {
    history.splice(50)
  }

  saveHistory(history, type)
}

export function clearHistory(type: "prediction" | "playground" = "prediction"): void {
  if (typeof window === "undefined") return

  const key = type === "prediction" ? STORAGE_KEYS.PREDICTION_HISTORY : STORAGE_KEYS.PLAYGROUND_HISTORY
  localStorage.removeItem(key)
}

export function isPklLoaded(): boolean {
  if (typeof window === "undefined") return false
  return sessionStorage.getItem(STORAGE_KEYS.PKL_LOADED) === "true"
}

export function setPklLoaded(loaded: boolean): void {
  if (typeof window === "undefined") return

  if (loaded) {
    sessionStorage.setItem(STORAGE_KEYS.PKL_LOADED, "true")
  } else {
    sessionStorage.removeItem(STORAGE_KEYS.PKL_LOADED)
  }
}

export interface UserPreferences {
  theme?: "light" | "dark"
  defaultProteinTarget?: string
  showAdvancedOptions?: boolean
}

export function getUserPreferences(): UserPreferences {
  if (typeof window === "undefined") return {}

  const stored = localStorage.getItem(STORAGE_KEYS.USER_PREFERENCES)
  return stored ? JSON.parse(stored) : {}
}

export function saveUserPreferences(preferences: UserPreferences): void {
  if (typeof window === "undefined") return

  const current = getUserPreferences()
  const updated = { ...current, ...preferences }
  localStorage.setItem(STORAGE_KEYS.USER_PREFERENCES, JSON.stringify(updated))
}
