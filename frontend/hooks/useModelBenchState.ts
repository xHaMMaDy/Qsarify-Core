"use client"

import { useState, useCallback } from 'react'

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

interface TuningStatus {
  [modelName: string]: 'idle' | 'running' | 'completed' | 'error'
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
  fpType: 'morgan',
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
  isTraining: false,
  trainingTaskId: null as string | null,
  trainingResults: null as any,
  activeReportTab: 'overview',
  
  // Tuning
  isTuning: false,
  tuningTaskId: null as string | null,
  tuningResults: {} as any,
  activeTuningTab: null as string | null,
  tuningStatus: {} as TuningStatus,
  
  // Download states
  downloadingTunedModel: false,
  downloadingTuningReport: false,
  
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

export function useModelBenchState() {
  const [state, setState] = useState(initialState)
  
  // Generic state update function
  const updateState = useCallback(<K extends keyof typeof initialState>(
    key: K,
    value: typeof initialState[K] | ((prev: typeof initialState[K]) => typeof initialState[K])
  ) => {
    setState(prev => ({
      ...prev,
      [key]: typeof value === 'function' ? (value as Function)(prev[key]) : value
    }))
  }, [])
  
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
  
  // Results management
  const setTrainingResults = useCallback((results: any) => {
    setState(prev => ({ ...prev, trainingResults: results }))
  }, [])
  
  const setTuningResults = useCallback((results: any) => {
    setState(prev => ({ ...prev, tuningResults: results }))
  }, [])
  
  // Tuning status management
  const updateTuningStatus = useCallback((modelName: string, status: TuningStatus[string]) => {
    setState(prev => ({
      ...prev,
      tuningStatus: {
        ...prev.tuningStatus,
        [modelName]: status
      }
    }))
  }, [])
  
  // Reset functions
  const resetSession = useCallback(() => {
    setState(initialState)
  }, [])
  
  const resetTraining = useCallback(() => {
    setState(prev => ({
      ...prev,
      isTraining: false,
      trainingTaskId: null,
      trainingResults: null,
      activeReportTab: 'overview'
    }))
  }, [])
  
  const resetTuning = useCallback(() => {
    setState(prev => ({
      ...prev,
      isTuning: false,
      tuningTaskId: null,
      tuningResults: {},
      activeTuningTab: null,
      tuningStatus: {}
    }))
  }, [])
  
  return {
    // State
    ...state,
    
    // Actions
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
    setTrainingResults,
    setTuningResults,
    resetSession,
    resetTraining,
    resetTuning,
    updateTuningStatus,
    setDownloadingTunedModel: (loading: boolean) => setState(prev => ({ ...prev, downloadingTunedModel: loading })),
    setDownloadingTuningReport: (loading: boolean) => setState(prev => ({ ...prev, downloadingTuningReport: loading }))
  }
}
