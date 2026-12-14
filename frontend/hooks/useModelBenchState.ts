"use client"

import { useState, useCallback, useRef, useEffect } from 'react'

import { computeErrorMessage, readComputeError } from "@/lib/compute-errors"
import type { fitOptions } from "@/lib/modelbench-preprocessing"
import { tuningFailureDetails } from "@/app/ModelBench/metrics"

// Types
interface Toast {
  id: string
  message: string
  type: 'success' | 'error' | 'warning' | 'info'
  timestamp: number
}

interface ErrorModal {
  isOpen: boolean
  title: string
  message: string
}

interface ModelConfig {
  selected: boolean
  hyperparameters: Record<string, any>
}

type Target = { data_id: string; kind: "training" | "tuning"; base_task_id?: string; model_name?: string }
type Identity = Target & { task_id: string }
type Slot = {
  id: string | null
  pending?: Promise<Identity>
  lifetime: AbortController
  work: AbortController
}

function matches(value: any, target: Target, id: string) {
  return value?.task_id === id && value.kind === target.kind && value.data_id === target.data_id &&
    value.model_name === target.model_name && value.base_task_id === target.base_task_id
}

function successful(entry: any, model: string, task: Identity) {
  const meta = entry?.artifact_metadata
  return !entry?.error && ["COMPLETED", "COMPLETED_WITH_UNAVAILABLE_METRICS"].includes(entry?.status) &&
    entry.metrics && typeof entry.metrics === "object" && !Array.isArray(entry.metrics) &&
    matches(meta, { ...task, model_name: model }, task.task_id) &&
    meta.artifact_kind === (task.kind === "training" ? "trained_model" : "tuned_model")
}

class StaleDataset extends Error {}

const post = (body: object, signal: AbortSignal) => ({
  method: "POST", headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body), signal, credentials: "include" as const,
})

// Only pointer rotations are serialized. Never wait behind a fit or a poll.
// Cancellation during a reservation needs its returned ID even after work is aborted.
async function reserve(slot: Slot, target: Target): Promise<Identity> {
  const previous = slot.pending
  const rotate = async () => {
    if (previous) await previous
    const signal = AbortSignal.any([slot.lifetime.signal, AbortSignal.timeout(30000)])
    signal.throwIfAborted()
    const { kind, ...scope } = target
    const response = await fetch("/api/training/cancel", post({
      ...scope, type: kind, expected_task_id: slot.id,
    }, signal))
    if (response.status === 403) throw new StaleDataset(await readComputeError(response))
    if (response.status === 409) {
      const conflict = await response.json()
      signal.throwIfAborted()
      const id = conflict?.current_task_id
      if (id === null || (typeof id === "string" && id.length)) {
        slot.id = id
        throw new Error("The current attempt changed. Retry to replace it or process your data again.")
      }
      throw new StaleDataset("The base fit is no longer current. Process your data again.")
    }
    if (response.status !== 200) throw new Error(await readComputeError(response))
    const result = await response.json()
    signal.throwIfAborted()
    const id = result?.task_id
    if (!id || typeof id !== "string" || id === slot.id || result.status !== "reserved" || !matches(result, target, id)) {
      throw new Error("ModelBench did not confirm the new attempt. Process your data again.")
    }
    slot.id = id
    return { ...target, task_id: id }
  }
  const pending = rotate()
  slot.pending = pending
  try {
    return await pending
  } finally {
    if (slot.pending === pending) slot.pending = undefined
  }
}

function waitForPoll(signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted()
    const stop = () => {
      clearTimeout(timer)
      reject(signal.reason)
    }
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", stop)
      resolve()
    }, 2000)
    signal.addEventListener("abort", stop, { once: true })
  })
}

function candidateErrors(failures: Record<string, { error?: string; reason?: string }> = {}) {
  return Object.entries(failures).map(([model, failure]) =>
    failure.error || `${model} failed (${failure.reason || "fit unavailable"}).`
  ).join(" ")
}

function without<T>(items: Record<string, T>, key: string) {
  const copy = { ...items }
  delete copy[key]
  return copy
}
// Initial state
const initialState = {
  // Tab management
  activeTab: 1,
  enabledTabs: [1],
  
  // Status
  statusText: 'Ready to start',
  statusDot: 'gray' as 'gray' | 'green' | 'yellow' | 'red',
  
  // File handling
  selectedFiles: [] as File[],
  uploadedFiles: [] as File[],
  isUploading: false,
  filePreviews: {} as Record<string, any>,
  
  // Feature engineering
  combineStrategy: 'concat',
  useOneHot: true,
  oneHotDropFirst: false,
  useFingerprints: true,
  fpType: 'Morgan',
  fpRadius: 2,
  fpNbits: 2048,
  usePhyschem: true,
  selectedDescriptors: ['MolWt', 'MolLogP', 'NumHDonors', 'NumHAcceptors', 'TPSA'] as string[],
  missingStrategy: 'mean',
  useResampling: false,
  isProcessing: false,
  processSummary: null as any,
  dataId: null as string | null,
  
  // Model configuration
  availableModels: [] as string[],
  modelConfigs: {} as Record<string, ModelConfig>,
  hyperparameters: {} as Record<string, any>,
  testSize: 0.2,
  
  // Training
  busy: {} as Record<string, "running" | "cancelling">,
  issues: {} as Record<string, string>,
  downloads: {} as Record<string, string>,
  trainingTaskId: null as string | null,
  trainingResults: null as any,
  activeReportTab: 'overview',
  
  // Tuning
  tuningResults: {} as Record<string, any>,
  activeTuningTab: null as string | null,

  // UI state
  toasts: [] as Toast[],
  errorModal: {
    isOpen: false,
    title: '',
    message: ''
  } as ErrorModal,
  changelogModalOpen: false,
  mobileMenuOpen: false,
  cachedChangelogHtml: '',
  changelogContent: ''
}

const featureKeys = new Set<keyof typeof initialState>([
  'combineStrategy', 'useOneHot', 'oneHotDropFirst', 'useFingerprints',
  'fpType', 'fpRadius', 'fpNbits', 'usePhyschem', 'selectedDescriptors',
  'missingStrategy', 'useResampling',
])

export function useModelBenchState() {
  const [state, setState] = useState(initialState)
  
  // Reject late process and polling responses after a dataset or feature change.
  const dataset = useRef<AbortController | null>(null)
  const trackDataset = useCallback(() => {
    if (!dataset.current || dataset.current.signal.aborted) dataset.current = new AbortController()
    const { signal } = dataset.current
    return Object.assign(() => !signal.aborted, { signal })
  }, [])

  // The empty key is the base slot. Each other slot belongs to one model on that base.
  const slots = useRef(new Map<string, Slot>())
  const discard = useCallback((includeBase: boolean) => {
    for (const [key, slot] of slots.current) {
      if (key || includeBase) {
        slot.lifetime.abort()
        slot.work.abort()
        slots.current.delete(key)
      }
    }
  }, [])

  useEffect(() => () => {
    dataset.current?.abort()
    discard(true)
  }, [discard])

  const resetSession = useCallback(() => {
    dataset.current?.abort()
    discard(true)
    setState(prev => ({
      ...initialState,
      availableModels: prev.availableModels,
      hyperparameters: prev.hyperparameters,
      modelConfigs: Object.fromEntries(prev.availableModels.map(model => [model, { selected: false, hyperparameters: {} }])),
    }))
  }, [discard])

  const invalidateDataset = useCallback(() => {
    dataset.current?.abort()
    discard(true)
    setState(prev => ({
      ...prev,
      isProcessing: false,
      isUploading: false,
      dataId: null,
      processSummary: null,
      enabledTabs: prev.enabledTabs.filter(tab => tab <= 2),
      activeTab: Math.min(prev.activeTab, 2),
      trainingResults: null,
      trainingTaskId: null,
      busy: {},
      issues: {},
      downloads: {},
      activeReportTab: 'overview',
      tuningResults: {},
      activeTuningTab: null,
    }))
  }, [discard])

  // Generic state update function
  const updateState = useCallback(<K extends keyof typeof initialState>(
    key: K,
    value: typeof initialState[K] | ((prev: typeof initialState[K]) => typeof initialState[K])
  ) => {
    if (featureKeys.has(key)) invalidateDataset()
    setState(prev => ({
      ...prev,
      [key]: typeof value === 'function' ? (value as Function)(prev[key]) : value
    }))
  }, [invalidateDataset])
  
  // Update multiple state values at once
  const updateMultipleState = useCallback((updates: Partial<typeof initialState>) => {
    setState(prev => ({ ...prev, ...updates }))
  }, [])
  
  // Tab management
  const enableTab = useCallback((tabNumber: number) => {
    setState(prev => ({
      ...prev,
      enabledTabs: [...new Set([...prev.enabledTabs, tabNumber])]
    }))
  }, [])
  
  const switchTab = useCallback((tabNumber: number) => {
    setState(prev => {
      if (prev.enabledTabs.includes(tabNumber)) {
        return { ...prev, activeTab: tabNumber }
      }
      return prev
    })
  }, [])
  
  // Toast management
  const showToast = useCallback((message: string, type: Toast['type'] = 'info') => {
    const toast: Toast = {
      id: Date.now().toString(),
      message,
      type,
      timestamp: Date.now()
    }
    setState(prev => ({
      ...prev,
      toasts: [...prev.toasts, toast]
    }))
    
    // Auto-remove toast after 5 seconds
    setTimeout(() => {
      setState(prev => ({
        ...prev,
        toasts: prev.toasts.filter(t => t.id !== toast.id)
      }))
    }, 5000)
  }, [])
  
  const removeToast = useCallback((toastId: string) => {
    setState(prev => ({
      ...prev,
      toasts: prev.toasts.filter(toast => toast.id !== toastId)
    }))
  }, [])
  
  // Error modal management
  const showErrorModal = useCallback((title: string, message: string) => {
    setState(prev => ({
      ...prev,
      errorModal: {
        isOpen: true,
        title,
        message
      }
    }))
  }, [])
  
  const hideErrorModal = useCallback(() => {
    setState(prev => ({
      ...prev,
      errorModal: {
        isOpen: false,
        title: '',
        message: ''
      }
    }))
  }, [])
  
  // Status management
  const setStatus = useCallback((text: string, dot: typeof initialState.statusDot = 'gray') => {
    setState(prev => ({
      ...prev,
      statusText: text,
      statusDot: dot
    }))
  }, [])
  
  // Model configuration
  const updateModelConfig = useCallback((modelName: string, config: Partial<ModelConfig>) => {
    setState(prev => ({
      ...prev,
      modelConfigs: {
        ...prev.modelConfigs,
        [modelName]: {
          ...prev.modelConfigs[modelName],
          ...config
        }
      }
    }))
  }, [])
  
  const toggleModelSelection = useCallback((modelName: string) => {
    setState(prev => ({
      ...prev,
      modelConfigs: {
        ...prev.modelConfigs,
        [modelName]: {
          ...prev.modelConfigs[modelName],
          selected: !prev.modelConfigs[modelName]?.selected
        }
      }
    }))
  }, [])
  
  const updateHyperparameter = useCallback((modelName: string, paramName: string, value: any) => {
    setState(prev => ({
      ...prev,
      modelConfigs: {
        ...prev.modelConfigs,
        [modelName]: {
          ...prev.modelConfigs[modelName],
          hyperparameters: {
            ...prev.modelConfigs[modelName]?.hyperparameters,
            [paramName]: value
          }
        }
      }
    }))
  }, [])
  
  function clearOutput(key: string, phase?: "running" | "cancelling", message = "") {
    if (!key) discard(false)
    setState(prev => {
      const results = key ? without(prev.tuningResults, key) : {}
      const active = key && prev.activeTuningTab !== key ? prev.activeTuningTab : null
      const limit = !key ? 3 : Object.keys(results).length ? 5 : 4
      const busy = key ? without(prev.busy, key) : {}
      const issues = key ? without(prev.issues, key) : {}
      return {
        ...prev,
        enabledTabs: prev.enabledTabs.filter(tab => tab <= limit),
        activeTab: key ? Math.min(prev.activeTab, limit) : 3,
        trainingResults: key ? prev.trainingResults : null,
        trainingTaskId: key ? prev.trainingTaskId : null,
        activeReportTab: key ? prev.activeReportTab : "overview",
        tuningResults: results,
        activeTuningTab: active ?? Object.keys(results)[0] ?? null,
        busy: phase ? { ...busy, [key]: phase } : busy,
        issues: message ? { ...issues, [key]: message } : issues,
        downloads: key ? without(prev.downloads, key) : {},
      }
    })
  }

  async function runFit(fit: ReturnType<typeof fitOptions>, model = "", cancel = false,
                        progress?: (value: string) => void) {
    if (!state.dataId || (model && (!state.trainingTaskId || !state.trainingResults?.[model]))) return
    const target: Target = model
      ? { kind: "tuning", data_id: state.dataId, model_name: model, base_task_id: state.trainingTaskId! }
      : { kind: "training", data_id: state.dataId }
    let slot = slots.current.get(model)
    if (!slot) {
      slot = { id: null, lifetime: new AbortController(), work: new AbortController() }
      slots.current.set(model, slot)
    }
    slot.work.abort()
    slot.work = new AbortController()
    const current = slot.work.signal
    clearOutput(model, cancel ? "cancelling" : "running")
    let uncertain = false
    try {
      const task = await reserve(slot, target)
      if (current.aborted) return
      if (cancel) {
        clearOutput(model, undefined, "Cancelled. No result was published here.")
        return
      }

      const names = model ? [model] : Object.keys(state.modelConfigs).filter(name => state.modelConfigs[name].selected)
      if (!fit || fit.data_id !== task.data_id) throw new StaleDataset("Process your data again before fitting.")
      if (!names.length) throw new Error("Select at least one model before training.")
      const params = {
        ...fit, task_id: task.task_id, model_names: names,
        ...(model ? { model_name: model, base_task_id: task.base_task_id } : {
          hyperparameters: Object.fromEntries(names.map(name => [name, state.modelConfigs[name].hyperparameters])),
        }),
      }
      const endpoint = model ? "tune-hyperparameters" : "train"
      const signal = AbortSignal.any([current, AbortSignal.timeout(15 * 60 * 1000)])
      uncertain = true
      const submit = await fetch("/api/training/" + endpoint, post(params, AbortSignal.any([signal, AbortSignal.timeout(30000)])))
      signal.throwIfAborted()
      if (submit.status !== 202) {
        uncertain = submit.status >= 500 || submit.ok
        if (submit.status === 403) throw new StaleDataset(await readComputeError(submit))
        throw new Error(await readComputeError(submit))
      }
      const started = await submit.json()
      signal.throwIfAborted()
      if (!matches(started, target, task.task_id) || started.status !== "pending") {
        throw new Error("The submission did not match the reserved attempt.")
      }

      while (!signal.aborted) {
        const response = await fetch("/api/training/task-status/" + encodeURIComponent(task.task_id), {
          credentials: "include", cache: "no-store", signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]),
        })
        signal.throwIfAborted()
        if (response.status !== 200) {
          if (response.status === 404) uncertain = false
          throw new Error(await readComputeError(response))
        }
        const result = await response.json()
        signal.throwIfAborted()
        if (!matches(result, target, task.task_id)) throw new Error("The status belongs to a different attempt.")
        if (result.status === "pending" || result.status === "running") {
          if (typeof result.progress === "string") progress?.(result.progress)
          await waitForPoll(signal)
          continue
        }
        if (result.status === "error") {
          uncertain = false
          const details = model ? tuningFailureDetails(result.failed_candidates) : candidateErrors(result.failed_candidates)
          throw new Error([result.error || "Fitting failed.", details].filter(Boolean).join(" "))
        }
        if (result.status !== "complete") throw new Error("Unrecognized fit status.")
        const entries = model ? { [model]: result.result } : result.result
        const successes = Object.keys(entries ?? {})
        if (!successes.length || successes.some(name => !names.includes(name) ||
            !successful(entries[name], name, task) || (!model && result.failed_candidates?.[name])) ||
            (!model && names.some(name => !entries[name] && !result.failed_candidates?.[name]))) {
          throw new Error("ModelBench could not verify the fitted models for this attempt.")
        }
        const partial = model ? tuningFailureDetails(result.result.failed_candidates) : candidateErrors(result.failed_candidates)
        const tab = model ? 5 : 4
        setState(prev => ({
          ...prev,
          busy: without(prev.busy, model),
          issues: partial ? { ...prev.issues, [model]: partial } : prev.issues,
          enabledTabs: [...new Set([...prev.enabledTabs, tab])],
          activeTab: tab,
          ...(model ? {
            tuningResults: { ...prev.tuningResults, [model]: result.result },
            activeTuningTab: model,
          } : {
            trainingResults: entries, trainingTaskId: task.task_id, activeReportTab: successes[0],
          }),
        }))
        return
      }
      signal.throwIfAborted()
    } catch (error) {
      if (current.aborted) return
      if (error instanceof StaleDataset) {
        invalidateDataset()
        showErrorModal("Processing required", error.message)
        return
      }
      let message = error?.name === "TimeoutError" ? "The request timed out." :
        computeErrorMessage(error, "Could not confirm this attempt. Check your connection and retry.")
      if (uncertain) {
        // A lost acknowledgement can hide an accepted job. Revoke only our own ID.
        clearOutput(model, "cancelling", message)
        try {
          await reserve(slot, target)
        } catch (reason) {
          if (current.aborted) return
          if (reason instanceof StaleDataset) {
            invalidateDataset()
            showErrorModal("Processing required", reason.message)
            return
          }
          message += " Cancellation unconfirmed. " + computeErrorMessage(reason, "Process the data again.")
        }
      }
      if (!current.aborted) clearOutput(model, undefined, cancel ? "Cancellation unconfirmed. " + message : message)
    }
  }

  async function download(model: string, tuned: boolean, report: boolean) {
    const key = tuned ? model : ""
    const slot = slots.current.get(key)
    const id = tuned ? state.tuningResults[model]?.artifact_metadata.task_id : state.trainingTaskId
    if (!slot || !id || slot.id !== id || slot.work.signal.aborted || !state.trainingResults?.[model]) return
    const current = slot.work.signal
    const kind = report ? (tuned ? "tuning-report" : "report") : (tuned ? "tuned-model" : "model")
    updateState("downloads", prev => ({ ...prev, [key]: kind }))
    try {
      const response = await fetch(`/api/download-${kind}/${encodeURIComponent(model)}?task_id=${encodeURIComponent(id)}`, {
        credentials: "include", cache: "no-store", signal: AbortSignal.any([current, AbortSignal.timeout(60000)]),
      })
      if (current.aborted) return
      if (response.status === 404) {
        slot.work.abort()
        clearOutput(key, undefined, "This fit is no longer available in this session.")
        return
      }
      if (!response.ok) throw new Error(await readComputeError(response))
      if (response.status !== 200 || !response.headers.get("content-disposition")?.startsWith("attachment")) {
        throw new Error("ModelBench did not return an attachment.")
      }
      const blob = await response.blob()
      if (current.aborted) return
      if (!blob.size) throw new Error("The download was empty.")
      const link = document.createElement("a")
      const url = URL.createObjectURL(blob)
      link.href = url
      link.download = `${kind}_${model}_${id}.${report ? "html" : "pkl"}`
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (error) {
      if (!current.aborted) showErrorModal("Download failed", computeErrorMessage(error, "Please retry this download."))
    } finally {
      if (!current.aborted) updateState("downloads", prev => without(prev, key))
    }
  }

  return {
    // State
    ...state,
    
    // Actions
    invalidateDataset,
    trackDataset,
    updateState,
    updateMultipleState,
    enableTab,
    switchTab,
    showToast,
    removeToast,
    showErrorModal,
    hideErrorModal,
    setStatus,
    updateModelConfig,
    toggleModelSelection,
    updateHyperparameter,
    resetSession,
    runFit,
    download,
  }
}
