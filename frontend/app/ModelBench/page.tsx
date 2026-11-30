"use client"

import { useEffect, useRef, useCallback, useState } from "react"
import { useModelBenchState } from "../../hooks/useModelBenchState"
import { useClientLogger } from "../../hooks/useClientLogger"
import { useKeyboardShortcuts } from "@/hooks/useKeyboardShortcuts"
import { LoadingSpinner } from "../../components/ui/loading-spinner"
import { Progress } from "../../components/ui/progress"
import { Skeleton } from "../../components/ui/skeleton"
import Link from "next/link"
import { FlaskConical, Brain, BarChart3, TestTubes, Rocket, Sparkles, Clock, Database, Crosshair, ChevronRight, Upload, Download, Loader2, ChevronDown, RefreshCw } from "lucide-react"
import { motion, AnimatePresence } from "framer-motion"
import SciTerm from "@/components/shared/SciTerm"
import { cn } from "@/lib/utils"

// Chart.js imports for client-side rendering
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  Title,
  Tooltip,
  Legend,
  ArcElement,
  PointElement,
  LineElement,
  LineController,
} from "chart.js"

ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  Title,
  Tooltip,
  Legend,
  ArcElement,
  PointElement,
  LineElement,
  LineController,
)

// Set Chart.js defaults
ChartJS.defaults.color = "#FFFFFF"
ChartJS.defaults.borderColor = "rgba(255, 255, 255, 0.25)"

const EASE_OUT_QUART: [number, number, number, number] = [0.25, 1, 0.5, 1]

const stagger = {
  hidden: {},
  show: { transition: { staggerChildren: 0.08 } },
}

const fadeUp = {
  hidden: { opacity: 0, y: 16 },
  show: { opacity: 1, y: 0, transition: { duration: 0.5, ease: EASE_OUT_QUART } },
}

const RECOMMENDED_MODELS = new Set([
  'RandomForestClassifier', 'XGBoost', 'LightGBM', 'GradientBoostingClassifier'
])
const STAGES = ["dataset", "features", "models", "train", "report"] as const

function WorkflowBreadcrumb({ currentStep }: { currentStep: 1 | 2 | 3 }) {
  const steps = [
    { label: "Collect Data", href: "/DataCollection", icon: Database },
    { label: "Train Models", href: "/ModelBench", icon: Brain },
    { label: "Predict", href: "/ModelPlayground", icon: Crosshair },
  ]
  return (
    <nav aria-label="Workflow progress" className="flex items-center gap-1 sm:gap-2 text-sm mb-8">
      {steps.map((step, i) => {
        const Icon = step.icon
        const isCurrent = i + 1 === currentStep
        const isPast = i + 1 < currentStep
        return (
          <span key={step.label} className="flex items-center gap-1 sm:gap-2">
            {i > 0 && (
              <ChevronRight className={cn("w-4 h-4 flex-shrink-0", isPast ? "text-rose-500/60" : "text-stone-700")} />
            )}
            {isCurrent ? (
              <span className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-rose-500/10 border border-rose-500/20 text-rose-400 font-semibold text-xs sm:text-sm" aria-current="step">
                <Icon className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Step {i + 1}:</span> {step.label}
              </span>
            ) : (
              <Link
                href={step.href}
                className={cn(
                  "flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs sm:text-sm transition-colors",
                  isPast
                    ? "text-stone-300 hover:text-white hover:bg-stone-800/50"
                    : "text-stone-600 hover:text-stone-400 hover:bg-stone-800/30"
                )}
              >
                <Icon className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{step.label}</span>
              </Link>
            )}
          </span>
        )
      })}
    </nav>
  )
}

export default function ModelBenchPage() {
  // Use centralized state management
  const {
    // State
    activeTab,
    enabledTabs,
    statusText,
    statusDot,
    selectedFiles,
    uploadedFiles,
    isUploading,
    filePreviews,
    combineStrategy,
    useOneHot,
    oneHotDropFirst,
    useFingerprints,
    fpType,
    fpRadius,
    fpNbits,
    usePhyschem,
    selectedDescriptors,
    missingStrategy,
    useResampling,
    isProcessing,
    processSummary,
    dataId,
    availableModels,
    modelConfigs,
    hyperparameters,
    testSize,
    isTraining,
    trainingTaskId,
    trainingResults,
    activeReportTab,
    isTuning,
    tuningTaskId,
    tuningResults,
    downloadingTunedModel,
    downloadingTuningReport,
    activeTuningTab,
    tuningStatus,
    toasts,
    errorModal,
    changelogModalOpen,
    mobileMenuOpen,
    cachedChangelogHtml,
    changelogContent,
    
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
    resetSession,
    resetTraining,
    resetTuning,
    updateTuningStatus,
    setDownloadingTunedModel,
    setDownloadingTuningReport,
  } = useModelBenchState()

  // Initialize client-side logging
  const logger = useClientLogger()

  // Local state for enhanced file preview
  const [expandedColumns, setExpandedColumns] = useState<Record<string, boolean>>({})
  const [showAllRows, setShowAllRows] = useState<Record<string, boolean>>({})
  const [showAllClassifiers, setShowAllClassifiers] = useState(false)

  // Training progress state
  const [trainingElapsed, setTrainingElapsed] = useState(0)
  const [trainingPhase, setTrainingPhase] = useState("")
  const trainingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const trainingModelCountRef = useRef(0)

  // Elapsed time counter — ticks every second while training is active
  useEffect(() => {
    if (isTraining) {
      setTrainingElapsed(0)
      trainingTimerRef.current = setInterval(() => {
        setTrainingElapsed((prev) => prev + 1)
      }, 1000)
    } else {
      if (trainingTimerRef.current) {
        clearInterval(trainingTimerRef.current)
        trainingTimerRef.current = null
      }
      setTrainingElapsed(0)
      setTrainingPhase("")
    }
    return () => {
      if (trainingTimerRef.current) {
        clearInterval(trainingTimerRef.current)
        trainingTimerRef.current = null
      }
    }
  }, [isTraining])

  // Derive phase text from backend progress or elapsed time as fallback
  const displayPhase = trainingPhase || (
    trainingElapsed < 3 ? "Preparing data..." :
    trainingElapsed < 8 ? "Initializing models..." :
    trainingElapsed < 20 ? "Training models..." :
    trainingElapsed < 45 ? "Cross-validating..." :
    "Evaluating results..."
  )

  const formatElapsedTime = (seconds: number) => {
    if (seconds < 60) return `${seconds}s`
    const mins = Math.floor(seconds / 60)
    const secs = seconds % 60
    return `${mins}m ${secs}s`
  }

  // Keyboard shortcut: Ctrl+Enter to start training
  const selectedModelCount = Object.values(modelConfigs).filter((config) => config.selected).length
  useKeyboardShortcuts([
    {
      key: "Enter",
      ctrl: true,
      handler: () => {
        if (!isTraining && selectedModelCount > 0) {
          runTraining()
        }
      },
    },
  ])

  // Canvas ref removed - 3D background handled by global Background3D component

  // Format inline markdown tokens (*bold*, _italic_, ~strikethrough~) into React nodes
  const formatInlineText = (text: string): React.ReactNode => {
    const regex = /\*(.+?)\*|_(.+?)_|~(.+?)~/g
    const parts: React.ReactNode[] = []
    let lastIndex = 0
    let partKey = 0
    let match
    while ((match = regex.exec(text)) !== null) {
      if (match.index > lastIndex) parts.push(text.slice(lastIndex, match.index))
      if (match[1] !== undefined) parts.push(<strong key={`fmt-${partKey++}`}>{match[1]}</strong>)
      else if (match[2] !== undefined) parts.push(<em key={`fmt-${partKey++}`}>{match[2]}</em>)
      else if (match[3] !== undefined) parts.push(<s key={`fmt-${partKey++}`}>{match[3]}</s>)
      lastIndex = match.index + match[0].length
    }
    if (lastIndex < text.length) parts.push(text.slice(lastIndex))
    return parts.length <= 1 ? (parts[0] ?? '') : <>{parts}</>
  }

  // Parse changelog text into safe React elements (no dangerouslySetInnerHTML)
  const parseChangelogText = (text: string): React.ReactNode[] => {
    const lines = text.split("\n")
    const elements: React.ReactNode[] = []
    let inCodeBlock = false
    let codeBlockLines: string[] = []
    let listItems: React.ReactNode[] = []
    let key = 0

    const flushList = () => {
      if (listItems.length > 0) {
        elements.push(<ul key={key++} className="space-y-1 my-2">{listItems}</ul>)
        listItems = []
      }
    }

    for (const line of lines) {
      if (line.trim() === "```") {
        if (inCodeBlock) {
          elements.push(<pre key={key++} className="bg-secondary rounded-lg p-3 text-sm overflow-x-auto my-2"><code>{codeBlockLines.join("\n")}</code></pre>)
          codeBlockLines = []
        }
        inCodeBlock = !inCodeBlock
        continue
      }

      if (inCodeBlock) {
        codeBlockLines.push(line)
        continue
      }

      const trimmed = line.trim()
      if (!trimmed) { flushList(); continue }

      if (trimmed.startsWith("### ")) {
        flushList()
        elements.push(<h4 key={key++} className="text-lg font-semibold text-foreground mt-4 mb-2">{trimmed.slice(4)}</h4>)
      } else if (trimmed.startsWith("## ")) {
        flushList()
        elements.push(<h3 key={key++} className="text-xl font-bold text-foreground mt-6 mb-3 pb-2 border-b border-border">{trimmed.slice(3)}</h3>)
      } else if (trimmed.startsWith("# ")) {
        flushList()
        elements.push(<h2 key={key++} className="text-2xl font-bold text-foreground mt-6 mb-3">{trimmed.slice(2)}</h2>)
      } else if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
        const content = trimmed.slice(2)
        listItems.push(
          <li key={key++} className="flex gap-2 text-sm text-muted-foreground">
            <span className="text-primary mt-1">•</span>
            <span>{formatInlineText(content)}</span>
          </li>
        )
      } else {
        flushList()
        elements.push(<p key={key++} className="text-sm text-muted-foreground my-1">{formatInlineText(trimmed)}</p>)
      }
    }

    flushList()
    return elements
  }

  // Show changelog modal — stores raw text, parsed to JSX at render time
  const showChangelog = async () => {
    updateState('changelogModalOpen', true)
    if (cachedChangelogHtml) {
      updateState('changelogContent', cachedChangelogHtml)
      return
    }

    const changelogUrl = "/changelog.txt"
    updateState('changelogContent', '')

    try {
      const response = await fetch(changelogUrl)
      if (!response.ok) {
        throw new Error(`Network response was not ok. Status: ${response.status}`)
      }
      const text = await response.text()
      updateState('cachedChangelogHtml', text)
      updateState('changelogContent', text)
    } catch (error) {
      console.error("Failed to fetch changelog:", error)
      updateState('changelogContent',
        'Could not load changelog. Check network access, then reopen changelog.'
      )
    }
  }

  // Enhanced API call function with comprehensive error handling
  const apiCall = async (endpoint: string, options: RequestInit & { isDownload?: boolean; isPolling?: boolean } = {}) => {
    const startTime = Date.now()
    
    // Log API call start
    logger.logApiCall({
      endpoint,
      method: options.method || 'GET',
      timestamp: new Date().toISOString(),
      type: 'request'
    })
    
    try {
      const response = await fetch(endpoint, { 
        ...options, 
        credentials: 'include' 
      })
      
      const duration = Date.now() - startTime
      
      if (options.isDownload) {
        if (!response.ok) {
          logger.logApiCall({
            endpoint,
            method: options.method || 'GET',
            status: response.status,
            error: `Failed to download file: ${response.statusText}`,
            duration,
            timestamp: new Date().toISOString(),
            type: 'error'
          })
          throw new Error(`Failed to download file: ${response.statusText}`)
        }
        
        logger.logApiCall({
          endpoint,
          method: options.method || 'GET',
          status: response.status,
          duration,
          timestamp: new Date().toISOString(),
          type: 'success'
        })
        return await response.blob()
      }

      const contentType = response.headers.get("content-type")
      if (contentType && contentType.indexOf("application/json") !== -1) {
        const data = await response.json()
        if (!response.ok) {
          const errorMessage = data.error || `HTTP error! status: ${response.status}`
          const errorDetails = data.details || 'No additional details provided.'
          
          logger.logApiCall({
            endpoint,
            method: options.method || 'GET',
            status: response.status,
            error: `${errorMessage}. Details: ${errorDetails}`,
            duration,
            timestamp: new Date().toISOString(),
            type: 'error'
          })
          
          throw new Error(`${errorMessage}\n\nDetails: ${errorDetails}`)
        }
        
        logger.logApiCall({
          endpoint,
          method: options.method || 'GET',
          status: response.status,
          duration,
          timestamp: new Date().toISOString(),
          type: 'success'
        })
        
        return data
      } else {
        // Handle non-JSON responses, like HTML error pages
        const text = await response.text()
        if (!response.ok) {
          logger.logApiCall({
            endpoint,
            method: options.method || 'GET',
            status: response.status,
            error: `API request failed with status ${response.status}. Response was not JSON.`,
            duration,
            timestamp: new Date().toISOString(),
            type: 'error'
          })
          throw new Error(`API request failed with status ${response.status}. Response was not JSON.`)
        }
        
        logger.logApiCall({
          endpoint,
          method: options.method || 'GET',
          status: response.status,
          duration,
          timestamp: new Date().toISOString(),
          type: 'success'
        })
        
        return text
      }
    } catch (error) {
      const duration = Date.now() - startTime
      
      // Log the error
      logger.logApiCall({
        endpoint,
        method: options.method || 'GET',
        error: String(error),
        duration,
        timestamp: new Date().toISOString(),
        type: 'error'
      })
      
      // Avoid showing modal for polling errors if they are handled elsewhere
      if (!options.isPolling) {
        showErrorModal('API Request Failed', String(error))
      }
      console.error(`API call to ${endpoint} failed:`, error)
      throw error
    }
  }

  // File handling
  const handleFileSelection = (files: FileList | null) => {
    if (files) {
      const fileArray = Array.from(files)
      logger.logUserAction({
        action: 'files_selected',
        details: { 
          fileCount: fileArray.length,
          fileNames: fileArray.map(f => f.name),
          totalSize: fileArray.reduce((sum, f) => sum + f.size, 0)
        },
        timestamp: new Date().toISOString()
      })
      updateState('selectedFiles', fileArray)
    }
  }

  const executeUpload = async () => {
    if (selectedFiles.length === 0) {
      logger.logUserAction({
        action: 'upload_validation_error',
        details: { error: 'No files selected' },
        timestamp: new Date().toISOString()
      })
      return
    }

    logger.logUserAction({
      action: 'start_file_upload',
      details: { 
        fileCount: selectedFiles.length,
        fileNames: selectedFiles.map(f => f.name)
      },
      timestamp: new Date().toISOString()
    })

    updateState('isUploading', true)
    const formData = new FormData()
    selectedFiles.forEach((file) => formData.append("files", file))

    try {
      const data = await apiCall("/api/training/upload", {
        method: "POST",
        body: formData,
      })
      
      logger.logUserAction({
        action: 'file_upload_success',
        details: { 
          fileCount: selectedFiles.length,
          previews: Object.keys(data.previews || {})
        },
        timestamp: new Date().toISOString()
      })
      
      updateMultipleState({
        uploadedFiles: selectedFiles,
        filePreviews: data.previews || {}
      })
      showToast(data.message, "success")
      enableTab(2)
    } catch (error) {
      // Error already handled by apiCall
      logger.logUserAction({
        action: 'file_upload_error',
        details: { 
          error: String(error),
          fileCount: selectedFiles.length
        },
        timestamp: new Date().toISOString()
      })
    } finally {
      updateState('isUploading', false)
    }
  }

  // Feature processing
  const runProcessing = async () => {
    const params = {
      combine_strategy: combineStrategy,
      use_one_hot: useOneHot,
      one_hot_column: "protein_id",
      one_hot_drop_first: oneHotDropFirst,
      use_fingerprints: useFingerprints,
      fingerprints: {
        type: fpType,
        radius: fpRadius,
        nbits: fpNbits,
      },
      use_physchem: usePhyschem,
      physchem: {
        descriptors: selectedDescriptors,
        missing_strategy: missingStrategy,
      },
      use_resampling: useResampling,
    }

    logger.logUserAction({
      action: 'start_data_processing',
      details: { 
        parameters: params,
        uploadedFileCount: uploadedFiles.length
      },
      timestamp: new Date().toISOString()
    })

    updateState('isProcessing', true)

    try {
      const data = await apiCall("/api/training/process-data", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(params),
      })

      logger.logUserAction({
        action: 'data_processing_success',
        details: { 
          dataId: data.data_id,
          summary: data.summary
        },
        timestamp: new Date().toISOString()
      })

      updateState('processSummary', data.summary)
      updateState('dataId', data.data_id) // Store the data_id from response
      showToast(data.message, "success")
      enableTab(3)
    } catch (error) {
      // Error already handled by apiCall
      logger.logUserAction({
        action: 'data_processing_error',
        details: { 
          error: String(error),
          parameters: params
        },
        timestamp: new Date().toISOString()
      })
    } finally {
      updateState('isProcessing', false)
    }
  }

  // Model training
  const runTraining = async () => {
    const selectedModelNames = Object.keys(modelConfigs).filter((name) => modelConfigs[name].selected)
    if (selectedModelNames.length === 0) {
      showToast("Please select at least one model", "error")
      logger.logUserAction({
        action: 'training_validation_error',
        details: { error: 'No models selected' },
        timestamp: new Date().toISOString()
      })
      return
    }

    // Log training start
    logger.logUserAction({
      action: 'start_training',
      details: { 
        selectedModels: selectedModelNames,
        testSize,
        dataId
      },
      timestamp: new Date().toISOString()
    })

    updateState('isTraining', true)
    trainingModelCountRef.current = selectedModelNames.length

    const params = {
      model_names: selectedModelNames,
      hyperparameters: Object.fromEntries(selectedModelNames.map((name) => [name, modelConfigs[name].hyperparameters])),
      test_size: testSize,
      data_id: dataId, // Include data_id in training request
    }

    try {
      const data = await apiCall("/api/training/train", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(params),
      })

      logger.logUserAction({
        action: 'training_task_created',
        details: { taskId: data.task_id, selectedModels: selectedModelNames },
        timestamp: new Date().toISOString()
      })

      updateState('trainingTaskId', data.task_id)
      
      // Check if task failed immediately (e.g., executor submission failure)
      setTimeout(async () => {
        try {
          const initialStatus = await apiCall(`/api/training/task-status/${data.task_id}`, { isPolling: true })
          if (initialStatus.status === "error") {
            const errorMessage = initialStatus.error || "Training failed to start"
            
            logger.logUserAction({
              action: 'training_startup_error',
              details: { taskId: data.task_id, error: errorMessage },
              timestamp: new Date().toISOString()
            })
            
            showErrorModal("Training Startup Error", errorMessage)
            updateState('isTraining', false)
            updateState('trainingTaskId', null)
            return
          }
        } catch (error) {
          console.error("Failed to check initial task status:", error)
          logger.logUserAction({
            action: 'training_status_check_error',
            details: { taskId: data.task_id, error: String(error) },
            timestamp: new Date().toISOString()
          })
        }
        
        // Start normal polling if no immediate error
        pollTrainingStatus(data.task_id)
      }, 500) // Check after 500ms to catch immediate failures
      
    } catch (error) {
      // Error already handled by apiCall
      logger.logUserAction({
        action: 'training_error',
        details: { error: String(error), selectedModels: selectedModelNames },
        timestamp: new Date().toISOString()
      })
      updateState('isTraining', false)
    }
  }

  // Poll training status
  const pollTrainingStatus = async (taskId: string) => {
    const poll = async () => {
      try {
        const result = await apiCall(`/api/training/task-status/${taskId}`, { isPolling: true })

        if (result.status === "complete") {
          logger.logUserAction({
            action: 'training_completed',
            details: { taskId, results: result.result },
            timestamp: new Date().toISOString()
          })
          
          updateState('trainingResults', result.result)
          updateState('isTraining', false)
          updateState('trainingTaskId', null)
          enableTab(4)
          switchTab(4)
          showToast("Training completed successfully!", "success")
          
          // Update session data for PDF downloads
          try {
            await apiCall("/api/training/update-session-data", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ type: "training", results: result.result }),
            })
          } catch (error) {
            console.error("Failed to update session data:", error)
            logger.logUserAction({
              action: 'training_session_update_error',
              details: { taskId, error: String(error) },
              timestamp: new Date().toISOString()
            })
          }
        } else if (result.status === "error") {
          const errorMessage = result.error || "Training failed. Review model/data settings and retry from the Training stage."
          
          logger.logUserAction({
            action: 'training_failed',
            details: { taskId, error: errorMessage },
            timestamp: new Date().toISOString()
          })
          
          showErrorModal("Training Error", errorMessage)
          updateState('isTraining', false)
          updateState('trainingTaskId', null)
        } else if (result.status === "not_found") {
          // Task not found on server (likely due to server restart)
          logger.logUserAction({
            action: 'training_task_not_found',
            details: { taskId },
            timestamp: new Date().toISOString()
          })
          
          updateState('isTraining', false)
          updateState('trainingTaskId', null)
          showToast("Training task was reset. Please start training again.", "warning")
        } else if (result.status === "pending" || result.status === "running") {
          // Show progress if available
          if (result.progress) {
            setTrainingPhase(result.progress)
            logger.logUserAction({
              action: 'training_progress',
              details: { taskId, progress: result.progress, status: result.status },
              timestamp: new Date().toISOString()
            })
          }
          // Continue polling
          setTimeout(poll, 2000)
        } else {
          // Unknown status, continue polling but log it
          console.warn(`Unknown task status: ${result.status}`)
          logger.logUserAction({
            action: 'training_unknown_status',
            details: { taskId, status: result.status },
            timestamp: new Date().toISOString()
          })
          setTimeout(poll, 2000)
        }
      } catch (error) {
        console.error("Polling error:", error)
        logger.logUserAction({
          action: 'training_polling_error',
          details: { taskId, error: String(error) },
          timestamp: new Date().toISOString()
        })
        showErrorModal("Training Status Error", `Unable to refresh training status. Check network/API health, then retry training. Details: ${String(error)}`)
        updateState('isTraining', false)
        updateState('trainingTaskId', null)
      }
    }
    poll()
  }

  // Model tuning
  const runTuning = async () => {
    const selectedModelNames = Object.keys(modelConfigs).filter((name) => modelConfigs[name].selected)
    if (selectedModelNames.length === 0) {
      showToast("Please select at least one model", "error")
      return
    }

    updateState('isTuning', true)

    const params = {
      model_names: selectedModelNames,
      test_size: testSize,
    }

    try {
      const data = await apiCall("/api/training/tune-hyperparameters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(params),
      })

      updateState('tuningTaskId', data.task_id)
      
      // Check if task failed immediately (e.g., executor submission failure)
      setTimeout(async () => {
        try {
          const initialStatus = await apiCall(`/api/training/task-status/${data.task_id}`, { isPolling: true })
          if (initialStatus.status === "error") {
            const errorMessage = initialStatus.error || "Tuning failed to start"
            showErrorModal("Tuning Startup Error", errorMessage)
            updateState('isTuning', false)
            updateState('tuningTaskId', null)
            return
          }
        } catch (error) {
          console.error("Failed to check initial task status:", error)
        }
        
        // Start normal polling if no immediate error
        pollTuningStatus(data.task_id)
      }, 500) // Check after 500ms to catch immediate failures
      
    } catch (error) {
      // Error already handled by apiCall
      updateState('isTuning', false)
    }
  }

  // Poll tuning status
  const pollTuningStatus = async (taskId: string) => {
    const poll = async () => {
      try {
        const result = await apiCall(`/api/training/task-status/${taskId}`, { isPolling: true })

        if (result.status === "complete") {
          // Store tuning results properly - result.result contains single model data
          if (result.result && typeof result.result === 'object') {
            const modelName = result.result.model_name
            if (modelName) {
              // Transform Flask backend structure to frontend expected structure
          const transformedResult = {
            ...result.result,
            confusion_matrix: result.result.plots?.cm || null,
            roc_data: result.result.plots?.roc || null,
            feature_importance: result.result.plots?.fi || null
          }
          // Wrap single model result in proper structure
          updateState('tuningResults', { ...tuningResults, [modelName]: transformedResult })
          updateState('activeTuningTab', modelName)
            } else {
              // Fallback: assume result.result is already properly structured
              updateState('tuningResults', { ...tuningResults, ...result.result })
              const firstModel = Object.keys(result.result)[0]
              if (firstModel) {
                updateState('activeTuningTab', firstModel)
              }
            }
          }
          updateState('isTuning', false)
          updateState('tuningTaskId', null)
          enableTab(5)
          switchTab(5)
          showToast("Tuning completed successfully!", "success")
          
          // Update session data for PDF downloads
          try {
            await apiCall("/api/training/update-session-data", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ type: 'tuning', results: result.result })
            })
          } catch (error) {
            console.error('Failed to update session data:', error)
          }
        } else if (result.status === "error") {
          const errorMessage = result.error || "Tuning failed. Review selected models and hyperparameter ranges, then retry."
          showErrorModal("Tuning Error", errorMessage)
          updateState('isTuning', false)
          updateState('tuningTaskId', null)
        } else if (result.status === "not_found") {
          // Task not found on server (likely due to server restart)
          updateState('isTuning', false)
          updateState('tuningTaskId', null)
          showToast("Tuning task was reset. Please start tuning again.", "warning")
        } else if (result.status === "pending" || result.status === "running") {
          // Show progress if available
          if (result.progress) {
          }
          // Continue polling
          setTimeout(poll, 2000)
        } else {
          // Unknown status, continue polling but log it
          console.warn(`Unknown task status: ${result.status}`)
          setTimeout(poll, 2000)
        }
      } catch (error) {
        console.error("Tuning polling error:", error)
        showErrorModal("Tuning Status Error", `Unable to refresh tuning status. Check network/API health, then retry tuning. Details: ${String(error)}`)
        updateState('isTuning', false)
        updateState('tuningTaskId', null)
      }
    }
    poll()
  }

  // Handle individual model tuning
  const handleStartTuning = async (modelName: string) => {
    // Log tuning start
    logger.logTuningStep({
      step: 'tuning_start',
      modelName,
      testSize,
      timestamp: new Date().toISOString()
    })
    
    logger.logUserAction({
      action: 'start_hyperparameter_tuning',
      details: { modelName, testSize },
      timestamp: new Date().toISOString()
    })
    
    updateTuningStatus(modelName, 'running')
    
    try {
      const data = await apiCall("/api/training/tune-hyperparameters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ 
          model_names: [modelName],
          test_size: testSize,
        }),
      })

      logger.logTuningStep({
        step: 'tuning_task_created',
        modelName,
        taskId: data.task_id,
        timestamp: new Date().toISOString()
      })

      showToast(`Hyperparameter tuning started for ${modelName}`, "info")
      pollIndividualTuningStatus(data.task_id, modelName)
    } catch (error) {
      logger.logTuningStep({
        step: 'tuning_error',
        modelName,
        error: String(error),
        timestamp: new Date().toISOString()
      })
      
      updateTuningStatus(modelName, 'error')
      showErrorModal("Tuning Error", `Failed to start tuning for ${modelName}`)
    }
  }

  // Poll individual model tuning status
  const pollIndividualTuningStatus = async (taskId: string, modelName: string) => {
    const poll = async () => {
      try {
        const result = await apiCall(`/api/training/task-status/${taskId}`, { isPolling: true })

        if (result.status === "complete") {
          updateTuningStatus(modelName, 'completed')
          showToast(`Hyperparameter tuning completed for ${modelName}!`, "success")
          // Transform Flask backend structure to frontend expected structure
          const transformedResult = {
            ...result.result,
            confusion_matrix: result.result.plots?.cm || null,
            roc_data: result.result.plots?.roc || null,
            feature_importance: result.result.plots?.fi || null
          }
          // Update tuning results using functional update to avoid stale closure
          updateState('tuningResults', (prevResults: any) => ({ ...prevResults, [modelName]: transformedResult }))
          // Set the active tuning tab to the completed model
          updateState('activeTuningTab', modelName)
          enableTab(5)
          switchTab(5)
          
          // Update session data for PDF downloads
          try {
            await apiCall("/api/training/update-session-data", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ type: 'tuning', results: { [modelName]: result.result } })
            })
          } catch (error) {
            console.error('Failed to update session data:', error)
          }
        } else if (result.status === "error") {
          updateTuningStatus(modelName, 'error')
          showErrorModal("Tuning Error", `Tuning failed for ${modelName}: ${result.error}`)
        } else if (result.status === "not_found") {
          updateTuningStatus(modelName, 'error')
          showToast(`Tuning task for ${modelName} was reset. Please start tuning again.`, "warning")
        } else {
          // Continue polling
          setTimeout(poll, 2000)
        }
      } catch (error) {
        updateTuningStatus(modelName, 'error')
        showErrorModal("Polling Error", `Failed to check tuning status for ${modelName}`)
      }
    }
    poll()
  }

  // Reset application
  const handleReset = async () => {
    try {
      await apiCall("/api/training/reset", { method: "POST" })
      // Reset all state using the centralized reset function
      resetSession()
      showToast("Application reset successfully", "success")
    } catch (error) {
      // Error already handled by apiCall
    }
  }

  // Enhanced download functionality with comprehensive error handling
  const handleDownload = async (endpoint: string, filename: string, type: 'model' | 'report' = 'model') => {
    try {
      const blob = await apiCall(endpoint, { isDownload: true })
      
      // Create download link
      const url = window.URL.createObjectURL(blob as Blob)
      const link = document.createElement('a')
      link.href = url
      link.download = filename
      link.style.display = 'none'
      document.body.appendChild(link)
      link.click()
      
      // Delay cleanup to let the browser process the download
      setTimeout(() => {
        document.body.removeChild(link)
        window.URL.revokeObjectURL(url)
      }, 1000)
      
      showToast(`${type === 'model' ? 'Model' : 'Report'} downloaded successfully!`, "success")
    } catch (error) {
      // Error already handled by apiCall
      console.error(`Download failed for ${filename}:`, error)
    }
  }

  // Handler for downloading tuned model
  const handleDownloadTunedModel = async () => {
    if (!activeTuningTab || !tuningResults[activeTuningTab]) return
    
    setDownloadingTunedModel(true)
    try {
      await handleDownload(
        `/api/download-tuned-model/${activeTuningTab}`,
        `tuned_model_${activeTuningTab}.pkl`,
        'model'
      )
    } finally {
      setDownloadingTunedModel(false)
    }
  }

  // Handler for downloading tuning report
  const handleDownloadTuningReport = async () => {
    if (!activeTuningTab || !tuningResults[activeTuningTab]) return
    
    setDownloadingTuningReport(true)
    try {
      await handleDownload(
        `/api/download-tuning-report/${activeTuningTab}`,
        `tuning_report_${activeTuningTab}.html`,
        'report'
      )
    } finally {
      setDownloadingTuningReport(false)
    }
  }

  // Enhanced loading state management
  const setLoadingState = (buttonId: string, isLoading: boolean, loadingText = 'Loading...') => {
    const button = document.getElementById(buttonId) as HTMLButtonElement
    if (!button) return
    
    if (isLoading) {
      button.disabled = true
      button.dataset.originalText = button.textContent || ''
      button.innerHTML = `<span class="loading-spinner"></span> ${loadingText}`
    } else {
      button.disabled = false
      button.innerHTML = button.dataset.originalText || 'Button'
    }
  }

  // Chart rendering functions
  const renderConfusionMatrixChart = (canvasId: string, cmData: number[][]) => {
    const canvas = document.getElementById(canvasId) as HTMLCanvasElement
    if (!canvas) {
      console.error('Canvas element not found:', canvasId)
      return
    }
    
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      console.error('Canvas context not available for:', canvasId)
      return
    }
    
    // Destroy existing chart if it exists
    const existingChart = ChartJS.getChart(canvas)
    if (existingChart) {
      existingChart.destroy()
    }
    
    // Calculate comprehensive metrics following scikit-learn best practices
    const tn = cmData[0][0]  // True Negatives
    const fp = cmData[0][1]  // False Positives
    const fn = cmData[1][0]  // False Negatives
    const tp = cmData[1][1]  // True Positives
    
    const totalSamples = tn + fp + fn + tp
    const accuracy = ((tn + tp) / totalSamples * 100).toFixed(1)
    const precision = tp / (tp + fp) || 0
    const recall = tp / (tp + fn) || 0
    const specificity = tn / (tn + fp) || 0
    const f1Score = 2 * (precision * recall) / (precision + recall) || 0
    
    // Create heatmap-style visualization using matrix layout
    const heatmapData = [
      { x: 'Predicted\nInactive', y: 'Actual\nInactive', v: tn, label: `TN: ${tn}`, color: 'rgba(34, 197, 94, 0.8)' },
      { x: 'Predicted\nActive', y: 'Actual\nInactive', v: fp, label: `FP: ${fp}`, color: 'rgba(239, 68, 68, 0.7)' },
      { x: 'Predicted\nInactive', y: 'Actual\nActive', v: fn, label: `FN: ${fn}`, color: 'rgba(251, 146, 60, 0.7)' },
      { x: 'Predicted\nActive', y: 'Actual\nActive', v: tp, label: `TP: ${tp}`, color: 'rgba(220, 38, 38, 0.8)' }
    ]
    
    new ChartJS(ctx, {
      type: 'scatter',
      data: {
        datasets: [{
          label: 'Confusion Matrix',
          data: heatmapData.map((point, index) => ({
            x: index % 2,
            y: Math.floor(index / 2),
            v: point.v,
            label: point.label,
            backgroundColor: point.color,
            borderColor: point.color.replace('0.8', '1').replace('0.7', '1'),
            borderWidth: 2,
            pointRadius: Math.max(20, Math.min(50, point.v / totalSamples * 100 + 20))
          })),
          pointBackgroundColor: heatmapData.map(p => p.color),
          pointBorderColor: heatmapData.map(p => p.color.replace('0.8', '1').replace('0.7', '1')),
          pointBorderWidth: 2,
          pointRadius: heatmapData.map(p => Math.max(20, Math.min(50, p.v / totalSamples * 100 + 20)))
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          title: {
            display: true,
            text: `Confusion Matrix (Accuracy: ${accuracy}%)`,
            color: '#f3f4f6',
            font: { size: 16, weight: 'bold' },
            padding: { top: 10, bottom: 20 }
          },
          legend: { display: false },
          tooltip: {
            backgroundColor: 'rgba(17, 24, 39, 0.95)',
            titleColor: '#f3f4f6',
            bodyColor: '#d1d5db',
            borderColor: '#374151',
            borderWidth: 1,
            cornerRadius: 8,
            displayColors: false,
            callbacks: {
              title: () => 'Classification Metrics',
              label: (context: any) => {
                const point = heatmapData[context.dataIndex]
                return [
                  point.label,
                  `Count: ${point.v} (${(point.v/totalSamples*100).toFixed(1)}%)`,
                  '',
                  `Precision: ${(precision*100).toFixed(1)}%`,
                  `Recall (Sensitivity): ${(recall*100).toFixed(1)}%`,
                  `Specificity: ${(specificity*100).toFixed(1)}%`,
                  `F1-Score: ${(f1Score*100).toFixed(1)}%`
                ]
              }
            }
          }
        },
        scales: {
          x: {
            type: 'linear',
            position: 'bottom',
            min: -0.5,
            max: 1.5,
            ticks: {
              stepSize: 1,
              callback: (value: any) => value === 0 ? 'Predicted\nInactive' : value === 1 ? 'Predicted\nActive' : '',
              color: '#d1d5db',
              font: { size: 12, weight: 'bold' }
            },
            grid: { display: false },
            title: {
              display: true,
              text: 'Predicted Class',
              color: '#f3f4f6',
              font: { size: 14, weight: 'bold' }
            }
          },
          y: {
            type: 'linear',
            min: -0.5,
            max: 1.5,
            ticks: {
              stepSize: 1,
              callback: (value: any) => value === 0 ? 'Actual\nInactive' : value === 1 ? 'Actual\nActive' : '',
              color: '#d1d5db',
              font: { size: 12, weight: 'bold' }
            },
            grid: { display: false },
            title: {
              display: true,
              text: 'Actual Class',
              color: '#f3f4f6',
              font: { size: 14, weight: 'bold' }
            }
          }
        },
        interaction: {
          intersect: false,
          mode: 'point'
        }
      }
    })
    
    // Add metrics summary below the chart
    const metricsContainer = document.getElementById(`${canvasId}-metrics`)
    if (metricsContainer) {
      metricsContainer.innerHTML = `
        <div class="mt-4 grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
          <div class="bg-secondary/50 p-3 rounded-lg border border-border">
            <div class="text-muted-foreground text-xs uppercase tracking-wide">Precision</div>
            <div class="text-foreground font-semibold text-lg">${(precision*100).toFixed(1)}%</div>
          </div>
          <div class="bg-secondary/50 p-3 rounded-lg border border-border">
            <div class="text-muted-foreground text-xs uppercase tracking-wide">Recall</div>
            <div class="text-foreground font-semibold text-lg">${(recall*100).toFixed(1)}%</div>
          </div>
          <div class="bg-secondary/50 p-3 rounded-lg border border-border">
            <div class="text-muted-foreground text-xs uppercase tracking-wide">Specificity</div>
            <div class="text-foreground font-semibold text-lg">${(specificity*100).toFixed(1)}%</div>
          </div>
          <div class="bg-secondary/50 p-3 rounded-lg border border-border">
            <div class="text-muted-foreground text-xs uppercase tracking-wide">F1-Score</div>
            <div class="text-foreground font-semibold text-lg">${(f1Score*100).toFixed(1)}%</div>
          </div>
        </div>
      `
    }
  }
  
  const renderRocChart = (canvasId: string, rocData: { fpr: number[], tpr: number[], auc: number }, modelName?: string, color?: string) => {
    const canvas = document.getElementById(canvasId) as HTMLCanvasElement
    if (!canvas) return
    
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    
    // Destroy existing chart if it exists
    const existingChart = ChartJS.getChart(canvas)
    if (existingChart) {
      existingChart.destroy()
    }
    
    // Use provided color or default to primary
    const chartColor = color || '#e11d48'
    const gradientFill = ctx.createLinearGradient(0, 0, 0, 400)
    gradientFill.addColorStop(0, chartColor + '40')
    gradientFill.addColorStop(1, chartColor + '10')
    
    // Add diagonal reference line data
    const diagonalData = [{ x: 0, y: 0 }, { x: 1, y: 1 }]
    
    // Calculate performance metrics
    const aucCategory = rocData.auc >= 0.9 ? 'Excellent' : 
                       rocData.auc >= 0.8 ? 'Good' : 
                       rocData.auc >= 0.7 ? 'Fair' : 'Poor'
    
    new ChartJS(ctx, {
      type: 'line',
      data: {
        datasets: [{
          label: `ROC Curve (AUC = ${rocData.auc.toFixed(3)} - ${aucCategory})`,
          data: rocData.fpr.map((fp, i) => ({ x: fp, y: rocData.tpr[i] })),
          borderColor: chartColor,
          backgroundColor: gradientFill,
          borderWidth: 4,
          pointRadius: 3,
          pointHoverRadius: 8,
          pointBackgroundColor: chartColor,
          pointBorderColor: '#ffffff',
          pointBorderWidth: 2,
          pointHoverBackgroundColor: '#ffffff',
          pointHoverBorderColor: chartColor,
          pointHoverBorderWidth: 3,
          tension: 0.2,
          fill: true,
          order: 1
        }, {
          label: 'Random Classifier (AUC = 0.5)',
          data: diagonalData,
          borderColor: 'rgba(156, 163, 175, 0.8)',
          backgroundColor: 'transparent',
          borderWidth: 2,
          borderDash: [10, 5],
          pointRadius: 0,
          tension: 0,
          fill: false,
          order: 2
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: {
          duration: 1500,
          easing: 'easeOutCubic'
        },
        interaction: {
          intersect: false,
          mode: 'index'
        },
        plugins: {
          title: {
            display: !!modelName,
            text: modelName ? `${modelName} ROC Analysis` : 'ROC Curve Analysis',
            color: '#f3f4f6',
            font: {
              size: 18,
              weight: 'bold'
            },
            padding: {
              top: 15,
              bottom: 25
            }
          },
          legend: {
            display: true,
            position: 'top',
            labels: { 
              color: '#f3f4f6',
              usePointStyle: true,
              pointStyle: 'line',
              padding: 25,
              font: {
                size: 13,
                weight: 600
              }
            }
          },
          tooltip: {
            backgroundColor: 'rgba(0, 0, 0, 0.9)',
            titleColor: '#ffffff',
            bodyColor: '#e5e7eb',
            borderColor: '#6b7280',
            borderWidth: 1,
            cornerRadius: 12,
            displayColors: true,
            callbacks: {
              title: (context) => {
                if (context[0].datasetIndex === 0) {
                  return 'ROC Curve Point'
                }
                return 'Reference Line'
              },
              label: (context) => {
                if (context.datasetIndex === 0) {
                  const x = Number(context.parsed.x ?? 0)
                  const y = Number(context.parsed.y ?? 0)
                  const fpr = x.toFixed(3)
                  const tpr = y.toFixed(3)
                  const specificity = (1 - x).toFixed(3)
                  const sensitivity = y.toFixed(3)
                  
                  return [
                    `False Positive Rate: ${fpr}`,
                    `True Positive Rate: ${tpr}`,
                    `Specificity: ${specificity}`,
                    `Sensitivity: ${sensitivity}`,
                    `AUC Score: ${rocData.auc.toFixed(3)} (${aucCategory})`
                  ]
                }
                return 'Random classifier baseline'
              }
            }
          }
        },
        scales: {
          x: {
            type: 'linear',
            min: 0,
            max: 1,
            title: {
              display: true,
              text: 'False Positive Rate (1 - Specificity)',
              color: '#f3f4f6',
              font: {
                size: 14,
                weight: 'bold'
              },
              padding: 20
            },
            grid: { 
              color: 'rgba(255,255,255,0.1)',
              lineWidth: 1
            },
            ticks: { 
              color: '#f3f4f6',
              font: {
                size: 12,
                weight: 500
              },
              stepSize: 0.2
            }
          },
          y: {
            type: 'linear',
            min: 0,
            max: 1,
            title: {
              display: true,
              text: 'True Positive Rate (Sensitivity)',
              color: '#f3f4f6',
              font: {
                size: 14,
                weight: 'bold'
              },
              padding: 20
            },
            grid: { 
              color: 'rgba(255,255,255,0.1)',
              lineWidth: 1
            },
            ticks: { 
              color: '#f3f4f6',
              font: {
                size: 12,
                weight: 500
              },
              stepSize: 0.2
            }
          }
        }
      }
    })
  }
  
  const renderFeatureImportanceChart = (canvasId: string, fiData: { features: string[], importances: number[] }) => {
    const canvas = document.getElementById(canvasId) as HTMLCanvasElement
    if (!canvas) {
      console.error('FI Canvas element not found:', canvasId)
      return
    }
    
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      console.error('FI Canvas context not available for:', canvasId)
      return
    }
    
    // Destroy existing chart if it exists
    const existingChart = ChartJS.getChart(canvas)
    if (existingChart) {
      existingChart.destroy()
    }
    
    // Sort features by importance (descending) and take top 20 for comprehensive view
    const sortedData = fiData.features.map((feature, index) => ({
      feature,
      importance: fiData.importances[index]
    })).sort((a, b) => b.importance - a.importance).slice(0, 20)
    
    const sortedFeatures = sortedData.map(d => d.feature)
    const sortedImportances = sortedData.map(d => d.importance)
    
    // Enhanced SHAP-inspired color scheme with statistical significance indicators
    const maxImportance = Math.max(...sortedImportances)
    const minImportance = Math.min(...sortedImportances)
    const meanImportance = sortedImportances.reduce((a, b) => a + b, 0) / sortedImportances.length
    const stdImportance = Math.sqrt(sortedImportances.reduce((sq, n) => sq + Math.pow(n - meanImportance, 2), 0) / sortedImportances.length)
    
    // Create SHAP-inspired gradient colors with statistical significance
    const backgroundColors = sortedImportances.map((importance, index) => {
      const intensity = (importance - minImportance) / (maxImportance - minImportance)
      const isHighlySignificant = importance > meanImportance + 2 * stdImportance
      const isSignificant = importance > meanImportance + stdImportance
      
      if (isHighlySignificant) {
        // Very high importance - deep red/orange gradient
        return `rgba(239, 68, 68, ${0.7 + intensity * 0.3})`
      } else if (isSignificant) {
        // High importance - orange gradient  
        return `rgba(251, 146, 60, ${0.6 + intensity * 0.3})`
      } else if (importance > meanImportance) {
        // Above average - blue gradient
        return `rgba(220, 38, 38, ${0.5 + intensity * 0.3})`
      } else {
        // Below average - muted blue
        return `rgba(148, 163, 184, ${0.4 + intensity * 0.2})`
      }
    })
    
    const borderColors = sortedImportances.map((importance, index) => {
      const intensity = (importance - minImportance) / (maxImportance - minImportance)
      const isHighlySignificant = importance > meanImportance + 2 * stdImportance
      const isSignificant = importance > meanImportance + stdImportance
      
      if (isHighlySignificant) {
        return `rgba(220, 38, 38, ${0.8 + intensity * 0.2})`
      } else if (isSignificant) {
        return `rgba(234, 88, 12, ${0.8 + intensity * 0.2})`
      } else if (importance > meanImportance) {
        return `rgba(37, 99, 235, ${0.8 + intensity * 0.2})`
      } else {
        return `rgba(100, 116, 139, ${0.6 + intensity * 0.2})`
      }
    })
    
    new ChartJS(ctx, {
      type: 'bar',
      data: {
        labels: sortedFeatures,
        datasets: [{
          label: 'Feature Importance Score',
          data: sortedImportances,
          backgroundColor: backgroundColors,
          borderColor: borderColors,
          borderWidth: 2,
          borderRadius: 6,
          borderSkipped: false,
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        indexAxis: 'y',
        animation: {
          duration: 1400,
          easing: 'easeOutQuart'
        },
        interaction: {
          intersect: false,
          mode: 'index'
        },
        plugins: {
          title: {
            display: true,
            text: 'SHAP-Inspired Feature Importance Analysis',
            color: '#f3f4f6',
            font: {
              size: 18,
              weight: 'bold'
            },
            padding: {
              top: 15,
              bottom: 25
            }
          },
          legend: { 
            display: true,
            position: 'top',
            labels: {
              color: '#f3f4f6',
              usePointStyle: true,
              pointStyle: 'rectRounded',
              padding: 20,
              font: {
                size: 13,
                weight: 600
              }
            }
          },
          tooltip: {
            backgroundColor: 'rgba(15, 23, 42, 0.95)',
            titleColor: '#f1f5f9',
            bodyColor: '#e2e8f0',
            borderColor: 'rgba(148, 163, 184, 0.3)',
            borderWidth: 1,
            cornerRadius: 12,
            displayColors: true,
            padding: 12,
            titleFont: {
              size: 14,
              weight: 'bold'
            },
            bodyFont: {
              size: 12
            },
            callbacks: {
              title: (context) => {
                return `Feature: ${context[0].label}`
              },
              label: (context) => {
                const importance = Number(context.parsed.x ?? 0)
                const rank = context.dataIndex + 1
                const totalImportance = sortedImportances.reduce((sum, val) => sum + val, 0)
                const relativeImportance = ((importance / totalImportance) * 100).toFixed(1)
                const isHighlySignificant = importance > meanImportance + 2 * stdImportance
                const isSignificant = importance > meanImportance + stdImportance
                
                let significance = 'Low Significance'
                if (isHighlySignificant) {
                  significance = 'Very High Significance'
                } else if (isSignificant) {
                  significance = 'High Significance'
                } else if (importance > meanImportance) {
                  significance = 'Above Average'
                }
                
                const zScore = ((importance - meanImportance) / stdImportance).toFixed(2)
                
                return [
                  `Importance: ${importance.toFixed(4)}`,
                  `Relative: ${relativeImportance}%`,
                  `Rank: #${rank} of ${sortedImportances.length}`,
                  `Z-Score: ${zScore}`,
                  significance
                ]
              },
              afterLabel: (context) => {
                const importance = Number(context.parsed.x ?? 0)
                if (importance > meanImportance + 2 * stdImportance) {
                  return 'Critical feature for model predictions'
                } else if (importance > meanImportance + stdImportance) {
                  return 'Important feature for model performance'
                } else if (importance > meanImportance) {
                  return 'Contributes positively to model'
                } else {
                  return 'Minor contribution to model'
                }
              }
            }
          }
        },
        scales: {
          x: {
            grid: { 
              color: 'rgba(255,255,255,0.1)',
              lineWidth: 1
            },
            ticks: { 
              color: '#f3f4f6',
              font: {
                size: 12,
                weight: 500
              }
            },
            title: {
              display: true,
              text: 'Importance Score',
              color: '#f3f4f6',
              font: {
                size: 14,
                weight: 'bold'
              },
              padding: 20
            }
          },
          y: {
            grid: { 
              color: 'rgba(255,255,255,0.1)',
              lineWidth: 1
            },
            ticks: { 
              color: '#f3f4f6',
              font: {
                size: 11,
                weight: 500
              },
              maxTicksLimit: 20,
              callback: function(value, index) {
                const label = this.getLabelForValue(value as number)
                return label.length > 22 ? label.substring(0, 19) + '...' : label
              }
            },
            title: {
              display: true,
              text: 'Features (Top 20 with Statistical Significance)',
              color: '#f3f4f6',
              font: {
                size: 14,
                weight: 'bold'
              },
              padding: 20
            }
          }
        }
      }
    })
  }
  
  const renderOverlayRocChart = (canvasId: string, results: Record<string, any>) => {
    const canvas = document.getElementById(canvasId) as HTMLCanvasElement
    if (!canvas) return
    
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    
    // Destroy existing chart if it exists
    const existingChart = ChartJS.getChart(canvas)
    if (existingChart) {
      existingChart.destroy()
    }
    
    const colors = ['#e11d48', '#f59e0b', '#ef4444', '#10b981', '#8b5cf6', '#f97316', '#ec4899', '#06b6d4']
    const datasets = Object.entries(results).map(([modelName, result], index) => {
      // Handle both training results (plots.roc) and tuning results (roc_data)
      const rocData = result.plots?.roc || result.roc_data
      if (!rocData) return null
      
      const color = colors[index % colors.length]
      const aucCategory = rocData.auc >= 0.9 ? 'Excellent' : 
                         rocData.auc >= 0.8 ? 'Good' : 
                         rocData.auc >= 0.7 ? 'Fair' : 'Poor'
      
      return {
        label: `${modelName} (AUC: ${rocData.auc.toFixed(3)} - ${aucCategory})`,
        data: rocData.fpr.map((fp: number, i: number) => ({ 
          x: fp, 
          y: rocData.tpr[i] 
        })),
        borderColor: color,
        backgroundColor: color + '30',
        borderWidth: 4,
        pointRadius: 2,
        pointHoverRadius: 6,
        pointBackgroundColor: color,
        pointBorderColor: '#ffffff',
        pointBorderWidth: 1,
        pointHoverBackgroundColor: '#ffffff',
        pointHoverBorderColor: color,
        pointHoverBorderWidth: 2,
        tension: 0.2,
        fill: false
      }
    }).filter(Boolean)
    
    // Add diagonal reference line
    const diagonalDataset = {
      label: 'Random Classifier (AUC = 0.5)',
      data: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
      borderColor: 'rgba(156, 163, 175, 0.6)',
      backgroundColor: 'transparent',
      borderWidth: 2,
      borderDash: [8, 4],
      pointRadius: 0,
      tension: 0,
      fill: false,
      order: 999 // Ensure it's drawn behind other lines
    }
    
    const allDatasets = [...datasets.filter((dataset): dataset is NonNullable<typeof dataset> => dataset !== null), diagonalDataset]
    
    new ChartJS(ctx, {
      type: 'line',
      data: { 
        datasets: allDatasets
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: {
          duration: 1600,
          easing: 'easeOutCubic'
        },
        interaction: {
          intersect: false,
          mode: 'index'
        },
        plugins: {
          title: {
            display: true,
            text: 'Model Performance Comparison - ROC Curves',
            color: '#f3f4f6',
            font: {
              size: 20,
              weight: 'bold'
            },
            padding: {
              top: 20,
              bottom: 30
            }
          },
          legend: {
            display: true,
            position: 'right',
            labels: { 
              color: '#f3f4f6',
              usePointStyle: true,
              pointStyle: 'line',
              padding: 15,
              font: {
                size: 12,
                weight: 600
              },
              boxWidth: 20,
              boxHeight: 3
            }
          },
          tooltip: {
            backgroundColor: 'rgba(0, 0, 0, 0.95)',
            titleColor: '#ffffff',
            bodyColor: '#e5e7eb',
            borderColor: '#6b7280',
            borderWidth: 1,
            cornerRadius: 12,
            displayColors: true,
            callbacks: {
              title: (context) => {
                const modelName = context[0].dataset.label?.split(' (AUC')[0] || 'Model'
                return `${modelName} Performance`
              },
              label: (context) => {
                if (context.dataset.label?.includes('Random Classifier')) {
                  return 'Baseline random performance'
                }
                
                const x = Number(context.parsed.x ?? 0)
                const y = Number(context.parsed.y ?? 0)
                const fpr = x.toFixed(3)
                const tpr = y.toFixed(3)
                const specificity = (1 - x).toFixed(3)
                const sensitivity = y.toFixed(3)
                
                // Extract AUC from label
                const aucMatch = context.dataset.label?.match(/AUC: ([0-9.]+)/)
                const auc = aucMatch ? aucMatch[1] : 'N/A'
                const category = context.dataset.label?.match(/- (\w+)\)$/)?.[1] || 'Unknown'
                
                return [
                  `AUC Score: ${auc} (${category})`,
                  `False Positive Rate: ${fpr}`,
                  `True Positive Rate: ${tpr}`,
                  `Specificity: ${specificity}`,
                  `Sensitivity: ${sensitivity}`
                ]
              }
            }
          }
        },
        scales: {
          x: {
            type: 'linear',
            min: 0,
            max: 1,
            title: {
              display: true,
              text: 'False Positive Rate (1 - Specificity)',
              color: '#f3f4f6',
              font: {
                size: 14,
                weight: 'bold'
              },
              padding: 20
            },
            grid: { 
              color: 'rgba(255,255,255,0.1)',
              lineWidth: 1
            },
            ticks: { 
              color: '#f3f4f6',
              font: {
                size: 12,
                weight: 500
              },
              stepSize: 0.2
            }
          },
          y: {
            type: 'linear',
            min: 0,
            max: 1,
            title: {
              display: true,
              text: 'True Positive Rate (Sensitivity)',
              color: '#f3f4f6',
              font: {
                size: 14,
                weight: 'bold'
              },
              padding: 20
            },
            grid: { 
              color: 'rgba(255,255,255,0.1)',
              lineWidth: 1
            },
            ticks: { 
              color: '#f3f4f6',
              font: {
                size: 12,
                weight: 500
              },
              stepSize: 0.2
            }
          }
        }
      }
    })
  }

  // Fetch available models and hyperparameters
  const fetchModelsAndParams = useCallback(async () => {
    try {
      const response = await fetch("/api/training/models-and-params")
      const result = await response.json().catch(() => null)
      if (!response.ok || !result || !Array.isArray(result.models) || !result.hyperparameters) {
        throw new Error(result?.error || `Model catalog request failed (${response.status})`)
      }
      updateMultipleState({
        availableModels: result.models,
        hyperparameters: result.hyperparameters
      })

      // Initialize model configs
      const configs: Record<string, any> = {}
      result.models.forEach((model: string) => {
        configs[model] = {
          name: model,
          selected: false,
          hyperparameters: {},
        }
      })
      updateState('modelConfigs', configs)
    } catch (error) {
      console.error("Failed to fetch models and params:", error)
      updateMultipleState({
        availableModels: [],
        hyperparameters: {},
        modelConfigs: {},
      })
      setStatus("Model catalog unavailable", "red")
    }
  }, [setStatus, updateMultipleState, updateState])

  // Removed remaining 3D background code - handled by global Background3D component

  // Initialize on mount
  useEffect(() => {
    void fetchModelsAndParams()
    setStatus("Ready", "green")
  }, [fetchModelsAndParams, setStatus])

  // Helper function to get model color based on index
  const getModelColor = useCallback((modelName: string, results: Record<string, any>) => {
    const colors = ['#e11d48', '#f59e0b', '#ef4444', '#10b981', '#8b5cf6', '#f97316']
    const modelNames = Object.keys(results)
    const index = modelNames.indexOf(modelName)
    return colors[index % colors.length]
  }, [])

  // Render charts when training results are available
  useEffect(() => {
    if (trainingResults && activeReportTab && trainingResults[activeReportTab]) {
      const result = trainingResults[activeReportTab]
      
      // Render confusion matrix
      if ('confusion_matrix' in result) {
        setTimeout(() => {
          renderConfusionMatrixChart(`cm-chart-${activeReportTab}`, result.confusion_matrix as number[][])
        }, 100)
      }
      
      // Render ROC curve
      if ('plots' in result && result.plots?.roc) {
        const modelColor = getModelColor(activeReportTab, trainingResults)
        setTimeout(() => {
          renderRocChart(`roc-chart-${activeReportTab}`, result.plots.roc as { fpr: number[]; tpr: number[]; auc: number }, activeReportTab, modelColor)
        }, 100)
      }
      
      // Render feature importance
      if ('feature_importance' in result) {
        setTimeout(() => {
          renderFeatureImportanceChart(`fi-chart-${activeReportTab}`, result.feature_importance as { features: string[]; importances: number[] })
        }, 100)
      }
    }
  }, [trainingResults, activeReportTab, getModelColor])

  // Render tuning charts when tuning results are available
  useEffect(() => {
    if (tuningResults && Object.keys(tuningResults).length > 0) {
      const currentTab = activeTuningTab || Object.keys(tuningResults)[0]
      const result = tuningResults[currentTab]
      
      // Get model color once to avoid recalculation
      const modelColor = getModelColor(currentTab, tuningResults)
      
      // Render confusion matrix for tuned model
      if (result.confusion_matrix) {
        const canvasId = `tuned-cm-chart-${currentTab}`
        const canvas = document.getElementById(canvasId)
        setTimeout(() => {
          renderConfusionMatrixChart(canvasId, result.confusion_matrix)
        }, 100)
      }
      
      // Render ROC curve for tuned model
      if (result.roc_data) {
        setTimeout(() => {
          renderRocChart(`tuned-roc-chart-${currentTab}`, result.roc_data, `${currentTab} (Tuned)`, modelColor)
        }, 200)
      }
      
      // Render feature importance for tuned model- handle both object and array formats
      if (result.feature_importance) {
        const canvasId = `tuned-fi-chart-${currentTab}`
        const canvas = document.getElementById(canvasId)
        setTimeout(() => {
          let fiData
          if (Array.isArray(result.feature_importance)) {
            // If it's an array, assume it's [features, importances]
            fiData = {
              features: result.feature_importance[0] || [],
              importances: result.feature_importance[1] || []
            }
          } else if (typeof result.feature_importance === 'object') {
            // If it's an object, convert to the expected format
            const entries = Object.entries(result.feature_importance)
              .sort(([,a], [,b]) => (b as number) - (a as number))
              .slice(0, 15) // Top 15 features
            fiData = {
              features: entries.map(([feature]) => feature),
              importances: entries.map(([, importance]) => importance as number)
            }
          } else {
            console.warn('Unexpected feature importance format:', result.feature_importance)
            return
          }
          
          renderFeatureImportanceChart(canvasId, fiData)
        }, 300)
      }
    }
  }, [tuningResults, activeTuningTab, getModelColor])

  // Render overlay ROC chart for comparison
  useEffect(() => {
    if (trainingResults && Object.keys(trainingResults).length > 1) {
      setTimeout(() => {
        renderOverlayRocChart('overlay-roc-chart', trainingResults)
      }, 100)
    }
  }, [trainingResults])

  // Render overlay ROC chart for tuned models comparison
  useEffect(() => {
    if (tuningResults && Object.keys(tuningResults).length > 1) {
      setTimeout(() => {
        renderOverlayRocChart('tuned-overlay-roc-chart', tuningResults)
      }, 100)
    }
  }, [tuningResults])



  return (
    <>
      {/* 3D Background Canvas */}
      {/* Canvas removed - 3D background handled by global Background3D component */}



      {/* Toast Container - bottom right snackbar */}
      <div className="fixed bottom-6 right-6 z-[9999] flex flex-col gap-2">
        {toasts.map((toast) => (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            className={cn(
              "px-5 py-3 rounded-xl shadow-2xl text-sm font-medium backdrop-blur-md border",
              toast.type === "success"
                ? "bg-emerald-500/20 border-emerald-500/30 text-emerald-300"
                : toast.type === "warning"
                  ? "bg-amber-500/20 border-amber-500/30 text-amber-300"
                  : toast.type === "info"
                    ? "bg-sky-500/20 border-sky-500/30 text-sky-300"
                    : "bg-rose-500/20 border-rose-500/30 text-rose-300"
            )}
          >
            {toast.message}
          </motion.div>
        ))}
      </div>

      {/* Error Modal */}
      {errorModal.isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div
            className="absolute inset-0 bg-black/80 backdrop-blur-sm"
            onClick={() => hideErrorModal()}
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="relative bg-stone-950/90 backdrop-blur-xl border border-rose-500/30 rounded-2xl shadow-2xl w-full max-w-2xl m-4"
          >
            <div className="p-6">
              <div className="flex items-start">
                <div className="flex-shrink-0 bg-rose-500/20 rounded-full p-2">
                  <svg
                    className="h-6 w-6 text-rose-400"
                    xmlns="http://www.w3.org/2000/svg"
                    fill="none"
                    viewBox="0 0 24 24"
                    strokeWidth="1.5"
                    stroke="currentColor"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z"
                    />
                  </svg>
                </div>
                <div className="ml-4 flex-1">
                  <h3 className="text-lg font-semibold text-rose-400">{errorModal.title}</h3>
                  <div className="mt-2 text-sm text-stone-400 overflow-y-auto max-h-96">
                    <p className="whitespace-pre-wrap break-all">{errorModal.message}</p>
                  </div>
                </div>
              </div>
            </div>
            <div className="bg-stone-900/50 px-6 py-3 text-right rounded-b-2xl border-t border-stone-800/50">
              <button
                onClick={() => hideErrorModal()}
                className="bg-stone-800 hover:bg-stone-700 text-stone-200 font-medium py-2 px-5 rounded-xl transition-all duration-300 border border-stone-700/50"
              >
                Close
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {/* Fixed Header */}

      <div className="relative z-10 min-h-screen p-4 sm:p-6 lg:p-8">
        <motion.div
          className="max-w-7xl mx-auto"
          variants={stagger}
          initial="hidden"
          animate="show"
        >
          <motion.header variants={fadeUp} className="mb-10">
            <div className="flex items-center gap-3 mb-4">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/10 border border-rose-500/20 px-3 py-1 text-xs font-semibold text-rose-400 tracking-wide">
                <TestTubes className="w-3.5 h-3.5" /> Model Training
              </span>
            </div>
            <h1 className="text-3xl sm:text-4xl md:text-5xl font-extrabold tracking-tight text-white mb-3">
              ModelBench
            </h1>
            <p className="text-stone-400 max-w-2xl text-base sm:text-lg leading-relaxed mb-5">
              Train, tune, and compare QSAR classifiers end-to-end — from data upload to side-by-side evaluation.
            </p>
            <div className="inline-flex items-center text-sm font-medium text-stone-400 bg-stone-900/60 border border-stone-800/50 rounded-full px-4 py-1.5">
              <span className={cn("h-2 w-2 rounded-full mr-2", statusDot)}></span>
              <span>{statusText}</span>
            </div>
          </motion.header>

          <motion.div variants={fadeUp}>
            <WorkflowBreadcrumb currentStep={2} />
          </motion.div>

          <main>
            <motion.div variants={fadeUp} className="flex flex-col sm:flex-row sm:justify-between sm:items-end gap-4 mb-6 rounded-2xl bg-stone-950/60 backdrop-blur-xl border border-stone-800/50 p-4 sm:p-6 relative overflow-hidden">
              <div>
                <h2 className="text-sm font-semibold text-stone-300 mb-3">Workflow Stages</h2>
                <nav id="tab-nav-container" role="tablist" className="flex flex-wrap gap-2 relative z-10" aria-label="ModelBench workflow steps">
                {[
                  { id: 1, label: "Data Upload", icon: Upload },
                  { id: 2, label: "Features", icon: FlaskConical },
                  { id: 3, label: "Training", icon: Brain },
                  { id: 4, label: "Evaluation", icon: BarChart3 },
                  { id: 5, label: "Tuned Results", icon: Sparkles, hidden: !enabledTabs.includes(5) },
                ].filter(tab => !tab.hidden).map((tab) => {
                  const Icon = tab.icon
                  const isActive = activeTab === tab.id
                  const isEnabled = enabledTabs.includes(tab.id)
                  return (
                    <button
                      key={tab.id}
                      role="tab"
                      aria-selected={isActive}
                      aria-controls={`tab-content-${tab.id}`}
                      disabled={!isEnabled}
                      onClick={() => switchTab(tab.id)}
                      className={cn(
                        "flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium transition-all duration-300 border",
                        isActive
                          ? "bg-rose-500/15 border-rose-500/30 text-rose-400 shadow-lg shadow-rose-500/5"
                          : isEnabled
                          ? "border-stone-800/50 text-stone-400 hover:text-stone-200 hover:bg-stone-800/50 hover:border-stone-700/50"
                          : "border-transparent text-stone-700 cursor-not-allowed"
                      )}
                    >
                      <Icon className="w-4 h-4" />
                      <span className="hidden sm:inline">{tab.id}: {tab.label}</span>
                      <span className="sm:hidden">{tab.id}</span>
                    </button>
                  )
                })}
              </nav>
              </div>
              <button id="reset-btn" onClick={handleReset}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium border border-stone-700/50 text-stone-400 hover:text-stone-200 hover:bg-stone-800/50 transition-all duration-300 relative z-10"
                data-tippy-content="Reset all data and start over"
              >
                <RefreshCw className="w-4 h-4" /> Reset
              </button>
            </motion.div>

            {/* Tab 1: Data Upload */}
            {activeTab === 1 && (
              <motion.div
                id="tab-content-1" role="tabpanel" aria-labelledby="tab-link-1"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, ease: EASE_OUT_QUART }}
                className="bg-stone-950/60 backdrop-blur-xl border border-stone-800/50 rounded-2xl p-4 sm:p-8"
              >
                {/* Header */}
                <div className="flex items-center gap-3 mb-6">
                  <div className="w-3 h-3 bg-rose-500 rounded-full animate-pulse shadow-lg shadow-rose-500/20"></div>
                  <h2 className="text-xl font-bold text-white tracking-wide">Upload Data Files</h2>
                  <span className="bg-rose-500/10 text-rose-400 text-xs px-3 py-1 rounded-full font-medium border border-rose-500/20">
                    Step 1
                  </span>
                  <div className="flex-1 h-px bg-stone-800/50"></div>
                </div>
                <div className="max-w-2xl mx-auto">
                  <div className="bg-card p-6 rounded-2xl border border-border/60 hover:border-border/80 transition-all duration-500 shadow-xl hover:shadow-2xl relative overflow-hidden group">
                    <div className="absolute inset-0 bg-primary/6 opacity-0 group-hover:opacity-100 transition-opacity duration-700"></div>
                    <div className="relative z-10">
                      <p className="text-foreground/80 mb-6 text-center font-medium">
                        Select one or more CSV or Excel files. Files must contain 'smiles' and 'bioactivity_class' columns.
                      </p>
                  <input
                    type="file"
                    multiple
                    className="hidden"
                    accept=".csv,.xls,.xlsx"
                    onChange={(e) => handleFileSelection(e.target.files)}
                    id="file-input"
                  />
                      <label
                        htmlFor="file-input"
                        id="file-input-label"
                        className="file-input-label rounded-xl p-8 block cursor-pointer text-center bg-primary/8 border-2 border-dashed border-primary/30 hover:border-primary/50 hover:bg-primary/12 transition-all duration-300 transform"
                      >
                        <svg
                          className="mx-auto h-12 w-12 text-primary group-hover:text-primary/80 transition-colors duration-300"
                          xmlns="http://www.w3.org/2000/svg"
                          fill="none"
                          viewBox="0 0 24 24"
                          strokeWidth="1.5"
                          stroke="currentColor"
                        >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m.75 12l3 3m0 0l3-3m-3 3v-6m-1.5-9H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z"
                      />
                    </svg>
                        <span id="file-input-text" className="mt-3 block text-base font-semibold text-primary group-hover:text-primary/80 transition-colors duration-300">
                          {selectedFiles.length > 0
                            ? `${selectedFiles.length} file(s) selected`
                            : "Click to browse or drag & drop"}
                        </span>
                      </label>
                    </div>
                  </div>
                  
                  {/* Selected Files Display - Enhanced OCD Style */}
                  {selectedFiles.length > 0 && (
                    <div className="mt-8">
                      <div className="bg-card p-5 rounded-xl border border-border/50 shadow-lg">
                        <div className="flex items-center gap-3 mb-6">
                          <div className="w-2.5 h-2.5 bg-chart-2 rounded-full animate-pulse"></div>
                          <h3 className="text-base font-bold text-foreground tracking-wide">Selected Files</h3>
                          <div className="bg-emerald-500/20 text-emerald-400 text-xs px-2 py-1 rounded-full font-medium">
                            {selectedFiles.length} file{selectedFiles.length > 1 ? 's' : ''}
                          </div>
                          <div className="flex-1 h-px bg-border"></div>
                        </div>
                        <div className="space-y-2">
                          {selectedFiles.map((file, index) => (
                            <div key={index} className="group flex items-center justify-between bg-secondary p-3 rounded-lg border border-border/40 hover:border-border/60 transition-all duration-300 shadow-md hover:shadow-lg">
                              <div className="flex items-center space-x-3">
                                <div className="p-1.5 bg-primary/20 rounded-md border border-primary/30">
                                  <svg className="h-5 w-5 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                                  </svg>
                                </div>
                                <div>
                                  <p className="text-sm font-medium text-foreground group-hover:text-foreground transition-colors duration-300">{file.name}</p>
                                  <p className="text-xs text-muted-foreground">{(file.size / 1024 / 1024).toFixed(2)} MB</p>
                                </div>
                              </div>
                              <button
                                onClick={(e) => {
                                  e.preventDefault()
                                  const newFiles = selectedFiles.filter((_, i) => i !== index)
                                  updateState('selectedFiles', newFiles)
                                }}
                                className="p-1.5 text-primary hover:text-primary/80 hover:bg-primary/10 rounded-md transition-all duration-300 transform"
                                aria-label={`Remove ${file.name}`}
                                title="Remove file"
                              >
                                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                                </svg>
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                  {selectedFiles.length > 0 && (
                    <div className="mt-8">
                      <button id="upload-btn" onClick={executeUpload} disabled={isUploading}
                        className="action-button w-full group relative overflow-hidden bg-primary text-foreground font-semibold py-3 px-5 rounded-xl flex items-center justify-center transition-all duration-500 shadow-lg hover:shadow-xl border border-primary/30 hover:border-primary/50 disabled:cursor-not-allowed"
                      >
                        <div className="absolute inset-0 bg-foreground/5 opacity-0 group-hover:opacity-100 transition-opacity duration-500"></div>
                        <div className="relative z-10 flex items-center gap-2">
                          <div className="p-1.5 bg-foreground/10 rounded-md">
                            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                            </svg>
                          </div>
                          <span className="text-base font-semibold tracking-wide">Upload Selected Files</span>
                          {isUploading && (
                            <div className="ml-2">
                              <LoadingSpinner size="md" />
                            </div>
                          )}
                        </div>
                      </button>
                    </div>
                  )}
                  {uploadedFiles.length > 0 && (
                    <div className="mt-8">
                      <button id="proceed-btn" onClick={() => { enableTab(2); switchTab(2); }}
                        className="action-button w-full group relative overflow-hidden bg-chart-2 hover:bg-chart-2/90 text-foreground font-semibold py-3 px-5 rounded-xl flex items-center justify-center transition-all duration-500 shadow-lg border border-chart-2/30 hover:border-chart-2/50"
                      >
                        <div className="absolute inset-0 bg-foreground/5 opacity-0 group-hover:opacity-100 transition-opacity duration-500"></div>
                        <div className="relative z-10 flex items-center gap-2">
                          <span className="text-base font-semibold tracking-wide">Proceed to Feature Engineering</span>
                          <div className="p-1.5 bg-foreground/10 rounded-md group-hover:translate-x-1 transition-transform duration-300">
                            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7l5 5m0 0l-5 5m5-5H6" />
                            </svg>
                          </div>
                        </div>
                       </button>
                     </div>
                   )}
                </div>
                {filePreviews && Object.keys(filePreviews).length > 0 && (
                  <div id="file-previews" className="mt-12 space-y-8">
                    {Object.entries(filePreviews).map(([filename, preview]) => {
                      const isExpanded = expandedColumns[filename] || false
                      const showAll = showAllRows[filename] || false
                      const visibleColumns = isExpanded ? preview.columns : preview.columns?.slice(0, 5)
                      
                      return (
                        <div key={filename} className="bg-secondary p-6 rounded-xl border border-border/50 hover:border-primary/50 transition-all duration-500 shadow-lg hover:shadow-xl relative overflow-hidden group">
                          {/* Gradient overlay */}
                          <div className="absolute inset-0 bg-primary/4 opacity-0 group-hover:opacity-100 transition-opacity duration-700"></div>
                          
                          <div className="relative z-10">
                            {/* Enhanced Header */}
                            <div className="flex items-center justify-between mb-5">
                              <div className="flex items-center gap-3">
                                <div className="w-2.5 h-2.5 bg-primary rounded-full animate-pulse shadow-md"></div>
                                <h3 className="font-bold text-foreground text-lg tracking-wide">{filename}</h3>
                                <div className="bg-primary/20 text-primary text-sm px-3 py-1 rounded-full font-medium border border-primary/30">
                                  Data Preview
                                </div>
                              </div>
                              {preview.rows && (
                                <div className="flex items-center gap-2">
                                  <span className="text-sm text-foreground/80 bg-secondary px-3 py-1.5 rounded-full border border-border/50 shadow-md">
                                    <span className="font-semibold text-primary">{preview.rows}</span> rows × <span className="font-semibold text-primary">{preview.columns?.length || 0}</span> columns
                                  </span>
                                </div>
                              )}
                            </div>

                            {/* Enhanced Data Table */}
                            <div className="bg-card rounded-lg border border-border/50 overflow-hidden shadow-lg">
                              <div className="bg-primary/15 px-5 py-2.5 border-b border-border/50">
                                <div className="flex items-center justify-between">
                                  <h4 className="font-semibold text-primary text-sm tracking-wide">Dataset Preview</h4>
                                  <div className="flex items-center gap-2">
                                    <div className="w-2 h-2 bg-emerald-400 rounded-full animate-pulse"></div>
                                    <span className="text-xs text-foreground/80">First {Math.min(4, preview.rows)} rows</span>
                                  </div>
                                </div>
                              </div>
                              
                              <div className="overflow-auto max-h-80 scrollbar-thin scrollbar-thumb-muted-foreground/40 scrollbar-track-secondary">
                                <table className="w-full text-sm text-foreground/80 border border-border/50 rounded-xl overflow-hidden">
                                  <thead className="bg-secondary">
                                    <tr>
                                      {preview.columns && preview.columns.map((column: string, index: number) => (
                                        <th key={index} className="px-6 py-4 text-left font-semibold text-foreground/90 border-b border-border/50">
                                          {column}
                                        </th>
                                      ))}
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {(showAll ? preview.data : preview.data)?.slice(0, 4).map((row: any, rowIndex: number) => (
                                      <tr key={rowIndex} className="border-b border-border/30 hover:bg-secondary/40 transition-colors duration-200">
                                        {preview.columns && preview.columns.map((column: string, colIndex: number) => (
                                          <td key={colIndex} className="px-6 py-4 font-mono text-foreground/80">
                                            {row[column] !== null && row[column] !== undefined ? String(row[column]) : 'N/A'}
                                          </td>
                                        ))}
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                              
                              {preview.rows > 4 && (
                                <div className="bg-secondary px-5 py-2.5 border-t border-border/50">
                                  <button
                                    onClick={() => setShowAllRows(prev => ({ ...prev, [filename]: !showAll }))}
                                    className="w-full bg-primary/70 text-foreground font-medium py-2 px-3 rounded-md transition-all duration-300 shadow-md hover:shadow-lg border border-primary/30 hover:border-primary/50 group/btn"
                                  >
                                    <div className="flex items-center justify-center gap-2">
                                      <svg className={`h-4 w-4 transition-transform duration-300 ${showAll ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                                      </svg>
                                      <span>{showAll ? 'Show Less' : `Show All ${preview.rows} Rows`}</span>
                                    </div>
                                  </button>
                                </div>
                              )}
                            </div>

                            {/* Enhanced Column Display */}
                            {preview.columns && preview.columns.length > 0 && (
                              <div className="mt-5 pt-5 border-t border-border/50">
                                <div className="flex items-center justify-between mb-3">
                                  <div className="flex items-center gap-2">
                                    <div className="w-2 h-2 bg-primary rounded-full animate-pulse"></div>
                                    <h4 className="font-semibold text-foreground/90 tracking-wide text-sm">Detected Columns</h4>
                                    <div className="bg-primary/20 text-primary text-xs px-2 py-1 rounded-full font-medium border border-primary/30">
                                      {preview.columns.length} total
                                    </div>
                                  </div>
                                  
                                  {preview.columns.length > 5 && (
                                    <button
                                      onClick={() => setExpandedColumns(prev => ({ ...prev, [filename]: !isExpanded }))}
                                      className="bg-primary/50 text-foreground font-medium py-1.5 px-3 rounded-md transition-all duration-300 shadow-md hover:shadow-lg border border-primary/30 hover:border-primary/50 text-sm group/expand"
                                    >
                                      <div className="flex items-center gap-2">
                                        <svg className={`h-4 w-4 transition-transform duration-300 ${isExpanded ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                                        </svg>
                                        <span>{isExpanded ? 'Show Less' : `Show All ${preview.columns.length} Columns`}</span>
                                      </div>
                                    </button>
                                  )}
                                </div>
                                
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-3">
                                  {visibleColumns?.map((col: string, index: number) => (
                                    <div
                                      key={index}
                                      className={`group/col relative overflow-hidden rounded-lg border transition-all duration-300 hover:shadow-lg ${
                                        col.toLowerCase().includes('smiles') 
                                          ? 'bg-chart-2/20 text-chart-2 border-chart-2/40 hover:border-chart-2/60'
                                          : col.toLowerCase().includes('bioactivity') || col.toLowerCase().includes('class')
                                          ? 'bg-primary/20 text-primary border-primary/40 hover:border-primary/60'
                                          : 'bg-secondary text-foreground/80 border-border/40 hover:border-border/60'
                                      }`}
                                    >
                                      <div className="px-3 py-2">
                                        <div className="flex items-center gap-2">
                                          <div className={`w-1.5 h-1.5 rounded-full ${
                                            col.toLowerCase().includes('smiles') 
                                              ? 'bg-emerald-400'
                                              : col.toLowerCase().includes('bioactivity') || col.toLowerCase().includes('class')
                                              ? 'bg-destructive'
                                              : 'bg-muted-foreground'
                                          }`}></div>
                                          <span className="text-xs font-medium truncate">{col}</span>
                                        </div>
                                      </div>
                                      
                                      {/* Hover effect overlay */}
                                      <div className="absolute inset-0 bg-foreground/5 opacity-0 group-hover/col:opacity-100 transition-opacity duration-300"></div>
                                    </div>
                                  ))}
                                  
                                  {!isExpanded && preview.columns.length > 5 && (
                                    <div className="flex items-center justify-center p-3 bg-primary/10 border border-primary/30 rounded-lg border-dashed">
                                      <span className="text-xs text-primary font-medium">+{preview.columns.length - 5} more</span>
                                    </div>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </motion.div>
            )}

            {/* Tab 2: Feature Engineering */}
            {activeTab === 2 && (
              <motion.div
                id="tab-content-2" role="tabpanel" aria-labelledby="tab-link-2"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, ease: EASE_OUT_QUART }}
                className="bg-stone-950/60 backdrop-blur-xl border border-stone-800/50 rounded-2xl p-8"
              >
                  <div className="flex items-center gap-3 mb-8">
                    <div className="w-3 h-3 bg-rose-500 rounded-full animate-pulse shadow-lg shadow-rose-500/20"></div>
                    <h2 className="text-xl font-bold text-white tracking-wide">Configure & Run Feature Engineering</h2>
                    <span className="bg-rose-500/10 text-rose-400 text-xs px-3 py-1 rounded-full font-medium border border-rose-500/20">
                      Feature Setup
                    </span>
                    <div className="flex-1 h-px bg-stone-800/50"></div>
                  </div>
                <div className="space-y-8">
                  {/* Data Combination */}
                  <div className="bg-secondary p-6 rounded-2xl border border-border/50 hover:border-border/70 transition-all duration-300 shadow-lg hover:shadow-xl">
                    <div className="flex items-center gap-2 mb-6">
                      <div className="w-2 h-2 bg-chart-2 rounded-full animate-pulse"></div>
                      <h3 className="font-bold text-foreground tracking-wide text-xl">1. Data Combination</h3>
                      <div className="bg-emerald-500/20 text-emerald-400 text-xs px-2 py-1 rounded-full font-medium">
                        Strategy
                      </div>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
                      <div>
                        <label htmlFor="combine-strategy" className="block text-sm font-medium text-foreground/80 mb-1">
                          Combine Strategy
                        </label>
                        <select
                          id="combine-strategy"
                          value={combineStrategy}
                          onChange={(e) => updateState('combineStrategy', e.target.value)}
                          className="w-full rounded-lg p-2 bg-card/80 border border-border text-foreground"
                        >
                          <option value="outer">Union (all columns, fill missing with NaN)</option>
                          <option value="intersection">Intersection (only common columns)</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  {/* Feature Generation */}
                  <div className="bg-secondary p-6 rounded-2xl border border-border/50 hover:border-border/70 transition-all duration-300 shadow-lg hover:shadow-xl">
                    <div className="flex items-center gap-2 mb-6">
                      <div className="w-2 h-2 bg-primary rounded-full animate-pulse"></div>
                      <h3 className="font-bold text-foreground tracking-wide text-xl">2. Feature Generation</h3>
                      <div className="bg-primary/20 text-primary text-xs px-2 py-1 rounded-full font-medium">
                        Processing
                      </div>
                    </div>
                    <div className="space-y-6">
                      {/* One-Hot Encoding */}
                      <div>
                        <label className="flex items-center space-x-2 mb-3 cursor-pointer">
                          <div className="relative">
                            <input
                              type="checkbox"
                              checked={useOneHot}
                              onChange={(e) => updateState('useOneHot', e.target.checked)}
                              className={`h-5 w-5 rounded border-2 transition-all duration-300 appearance-none cursor-pointer ${
                                useOneHot
                                  ? 'bg-primary border-primary shadow-md shadow-primary/25' 
                                  : 'bg-secondary/80 border-border hover:border-primary/50'
                              }`}
                            />
                            {useOneHot && (
                              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                                <span className="text-foreground text-xs font-bold">✓</span>
                              </div>
                            )}
                          </div>
                          <span className="font-semibold text-lg">One-Hot Encode 'protein_id' Column</span>
                        </label>
                        {useOneHot && (
                          <div className="pl-7 pt-2">
                            <label className="flex items-center space-x-2">
              <div className="relative">
                <input
                  type="checkbox"
                  checked={oneHotDropFirst}
                  onChange={(e) => updateState('oneHotDropFirst', e.target.checked)}
                  className={`h-5 w-5 rounded border-2 transition-all duration-300 appearance-none cursor-pointer ${
                    oneHotDropFirst
                      ? 'bg-primary border-primary shadow-md shadow-primary/25' 
                      : 'bg-secondary/80 border-border hover:border-primary/50'
                  }`}
                />
                {oneHotDropFirst && (
                  <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                    <span className="text-foreground text-xs font-bold">✓</span>
                  </div>
                )}
              </div>
              <span>Drop First Category (to avoid multicollinearity)</span>
            </label>
                          </div>
                        )}
                      </div>

                      {/* Molecular Fingerprints */}
                      <div>
                        <label className="flex items-center space-x-2 mb-3 cursor-pointer">
                          <div className="relative">
                            <input
                              type="checkbox"
                              checked={useFingerprints}
                              onChange={(e) => updateState('useFingerprints', e.target.checked)}
                              className={`h-5 w-5 rounded border-2 transition-all duration-300 appearance-none cursor-pointer ${
                                useFingerprints
                                  ? 'bg-primary border-primary shadow-sm' 
                                  : 'bg-secondary/80 border-border hover:border-primary/50'
                              }`}
                            />
                            {useFingerprints && (
                              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                                <span className="text-foreground text-xs font-bold">✓</span>
                              </div>
                            )}
                          </div>
                          <span className="font-semibold text-lg">Molecular Fingerprints</span>
                        </label>
                        {useFingerprints && (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-4 pl-7">
                            <div>
                              <label htmlFor="fp-type" className="block text-sm font-medium">
                                Fingerprint Type
                              </label>
                              <select
                                id="fp-type"
                                value={fpType}
                                onChange={(e) => updateState('fpType', e.target.value)}
                                className="w-full rounded-lg p-2 mt-1 bg-card/80 border border-border text-foreground"
                              >
                                <option value="Morgan">Morgan</option>
                                <option value="RDKit">RDKit</option>
                                <option value="Topological">Topological</option>
                              </select>
                            </div>
                            <div className="grid grid-cols-2 gap-4">
                              <div>
                                <label htmlFor="fp-radius" className="block text-sm font-medium">
                                  Radius / Max Path
                                </label>
                                <input
                                  type="number"
                                  id="fp-radius"
                                  value={fpRadius}
                                  onChange={(e) => updateState('fpRadius', Number(e.target.value))}
                                  className="w-full rounded-lg p-2 mt-1 bg-card/80 border border-border text-foreground"
                                />
                              </div>
                              <div>
                                <label htmlFor="fp-nbits" className="block text-sm font-medium">
                                  nBits
                                </label>
                                <input
                                  type="number"
                                  id="fp-nbits"
                                  value={fpNbits}
                                  onChange={(e) => updateState('fpNbits', Number(e.target.value))}
                                  className="w-full rounded-lg p-2 mt-1 bg-card/80 border border-border text-foreground"
                                />
                              </div>
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Physicochemical Descriptors */}
                      <div>
                        <label className="flex items-center space-x-2 mb-3 cursor-pointer">
                          <div className="relative">
                            <input
                              type="checkbox"
                              checked={usePhyschem}
                              onChange={(e) => updateState('usePhyschem', e.target.checked)}
                              className={`h-5 w-5 rounded border-2 transition-all duration-300 appearance-none cursor-pointer ${
                                usePhyschem
                                  ? 'bg-chart-5 border-chart-5 shadow-sm' 
                                  : 'bg-secondary/80 border-border hover:border-chart-5/50'
                              }`}
                            />
                            {usePhyschem && (
                              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                                <span className="text-foreground text-xs font-bold">✓</span>
                              </div>
                            )}
                          </div>
                          <span className="font-semibold text-lg">Physicochemical Descriptors</span>
                        </label>
                        {usePhyschem && (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pl-7">
                            <div>
                              <label htmlFor="descriptors" className="block text-sm font-medium">
                                Descriptors
                              </label>
                              <select
                                multiple
                                id="descriptors"
                                value={selectedDescriptors}
                                onChange={(e) =>
                                  updateState('selectedDescriptors', Array.from(e.target.selectedOptions, (option) => option.value))
                                }
                                className="w-full rounded-lg p-2 mt-1 h-40 bg-card/80 border border-border text-foreground scrollbar-thin scrollbar-thumb-muted-foreground/40 scrollbar-track-secondary"
                              >
                                <option value="MolWt">MolWt</option>
                                <option value="MolLogP">MolLogP</option>
                                <option value="NumHDonors">NumHDonors</option>
                                <option value="NumHAcceptors">NumHAcceptors</option>
                                <option value="TPSA">TPSA</option>
                                <option value="NumRotatableBonds">NumRotatableBonds</option>
                                <option value="qed">qed</option>
                              </select>
                            </div>
                            <div>
                              <label htmlFor="missing-strategy" className="block text-sm font-medium">
                                Missing Value Strategy
                              </label>
                              <select
                                id="missing-strategy"
                                value={missingStrategy}
                                onChange={(e) => updateState('missingStrategy', e.target.value)}
                                className="w-full rounded-lg p-2 mt-1 bg-card/80 border border-border text-foreground"
                              >
                                <option value="mean">Impute with mean</option>
                                <option value="drop">Drop rows with missing values</option>
                                <option value="zero">Fill with zero</option>
                              </select>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Data Balancing */}
                  <div className="bg-secondary p-6 rounded-2xl border border-border/50 hover:border-border/70 transition-all duration-300 shadow-lg hover:shadow-xl">
                    <div className="flex items-center gap-2 mb-6">
                      <div className="w-2 h-2 bg-chart-3 rounded-full animate-pulse"></div>
                      <h3 className="font-bold text-foreground tracking-wide text-xl">3. Data Balancing</h3>
                      <div className="bg-amber-500/20 text-amber-400 text-xs px-2 py-1 rounded-full font-medium">
                        Balance
                      </div>
                    </div>
                    <label className="flex items-center space-x-2 cursor-pointer">
                      <div className="relative">
                        <input
                          type="checkbox"
                          checked={useResampling}
                          onChange={(e) => updateState('useResampling', e.target.checked)}
                          className={`h-5 w-5 rounded border-2 transition-all duration-300 appearance-none cursor-pointer ${
                            useResampling
                              ? 'bg-chart-3 border-chart-3 shadow-sm' 
                              : 'bg-secondary/80 border-border hover:border-chart-3/50'
                          }`}
                        />
                        {useResampling && (
                          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                            <span className="text-foreground text-xs font-bold">✓</span>
                          </div>
                        )}
                      </div>
                      <span className="font-semibold text-lg">Handle Class Imbalance (SMOTE-Tomek)</span>
                    </label>
                    <p className="text-sm text-muted-foreground mt-2 pl-7">
                      Uses a combination of over-sampling (SMOTE) and under-sampling (Tomek Links) to balance the
                      dataset. Recommended for imbalanced classes.
                    </p>
                  </div>
                </div>

                <div className="bg-secondary p-6 rounded-2xl border border-border/50 hover:border-border/70 transition-all duration-300 shadow-lg hover:shadow-xl mt-8">
                  <div className="flex items-center gap-2 mb-4">
                    <div className="w-2 h-2 bg-primary rounded-full animate-pulse"></div>
                    <h3 className="font-bold text-foreground tracking-wide text-lg">Execute Processing</h3>
                    <div className="bg-primary/20 text-primary text-xs px-2 py-1 rounded-full font-medium">
                      Run Pipeline
                    </div>
                  </div>
                  <div className="text-center">
                    <button
                      onClick={runProcessing}
                      disabled={isProcessing}
                      className="w-full max-w-xs mx-auto bg-primary text-foreground font-bold py-3 px-6 rounded-xl flex items-center justify-center transition-all duration-300 shadow-lg hover:shadow-xl border border-primary/30"
                    >
                      <span>⚙️ Process Data</span>
                      {isProcessing && (
                        <LoadingSpinner size="sm" className="ml-3" />
                      )}
                    </button>
                  </div>
                </div>

                {processSummary && (
                  <div className="mt-6 bg-secondary p-6 rounded-2xl border border-border/50 hover:border-border/70 transition-all duration-300 shadow-lg hover:shadow-xl text-center">
                    <div className="flex items-center justify-center gap-2 mb-6">
                      <div className="w-2 h-2 bg-chart-2 rounded-full animate-pulse"></div>
                      <h4 className="font-bold text-foreground tracking-wide text-xl">Data Processing Summary</h4>
                      <div className="bg-emerald-500/20 text-emerald-300 text-xs px-2 py-1 rounded-full font-medium">
                        Results
                      </div>
                    </div>
                    <p className="text-foreground/80 mb-4">
                      Final feature matrix shape: {processSummary.processed_shape?.[0]} rows, {processSummary.processed_shape?.[1]} features
                    </p>
                    
                    {processSummary.suggestion && (
                      <p className="mt-4 text-sm text-amber-300 bg-amber-900/50 p-3 rounded-md border border-amber-700">
                        {processSummary.suggestion}
                      </p>
                    )}
                    
                    <div className={`grid grid-cols-1 ${processSummary.resampled_distribution ? 'md:grid-cols-2' : ''} gap-4 mt-4 text-left`}>
                      <div>
                        <h5 className="font-semibold mb-1 text-foreground">Original Bioactivity Distribution</h5>
                        <ul className="text-muted-foreground pl-5 list-disc">
                          {Object.entries(processSummary.original_distribution || {}).map(([cls, count]) => (
                            <li key={cls}>{cls === '1' ? 'Active' : 'Inactive'}: {String(count)}</li>
                          ))}
                        </ul>
                      </div>
                      {processSummary.resampled_distribution && (
                        <div className="md:border-l border-border md:pl-4">
                          <h5 className="font-semibold mt-3 mb-1 text-foreground">Distribution After Resampling</h5>
                          <ul className="text-muted-foreground">
                            {Object.entries(processSummary.resampled_distribution).map(([cls, count]) => (
                              <li key={cls}>{cls === '1' ? 'Active' : 'Inactive'}: {String(count)}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                    
                    <button
                      onClick={() => {
                        enableTab(3)
                        switchTab(3)
                      }}
                      className="mt-6 bg-chart-2 hover:bg-chart-2/90 text-foreground font-bold py-3 px-6 rounded-xl transition-all duration-300 shadow-lg hover:shadow-xl border border-chart-2/30"
                    >
                      Proceed to Model Training →
                    </button>
                  </div>
                )}
              </motion.div>
            )}

            {/* Tab 3: Training */}
            {activeTab === 3 && (
              <motion.div
                id="tab-content-3" role="tabpanel" aria-labelledby="tab-link-3"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, ease: EASE_OUT_QUART }}
                className="bg-stone-950/60 backdrop-blur-xl border border-stone-800/50 rounded-2xl p-8"
              >
                  <div className="flex items-center gap-3 mb-8">
                    <div className="w-3 h-3 bg-rose-500 rounded-full animate-pulse shadow-lg shadow-rose-500/20"></div>
                    <h2 className="text-xl font-bold text-white tracking-wide">Model Training & Configuration</h2>
                    <span className="bg-rose-500/10 text-rose-400 text-xs px-3 py-1 rounded-full font-medium border border-rose-500/20">
                      Training Setup
                    </span>
                    <div className="flex-1 h-px bg-stone-800/50"></div>
                  </div>
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                  <div className="lg:col-span-1 bg-secondary p-6 rounded-2xl border border-border/50 hover:border-border/70 transition-all duration-300 shadow-lg hover:shadow-xl">
                    <div className="flex items-center gap-2 mb-4">
                      <div className="w-2 h-2 bg-primary rounded-full animate-pulse"></div>
                      <h3 className="font-bold text-foreground tracking-wide">1. Select Models & Settings</h3>
                    </div>
                    <p className="text-sm text-muted-foreground mb-4">
                      Select one or more classifiers to train. <SciTerm term="Random Forest">Random Forest</SciTerm> and <SciTerm term="XGBoost">XGBoost</SciTerm> are recommended for most <SciTerm term="QSAR">QSAR</SciTerm> datasets.
                    </p>
                    <div className="flex items-center justify-between mb-4 p-4 bg-card rounded-xl border border-border/70 hover:border-primary/60 transition-all duration-300 hover:shadow-lg group w-full">
                      <label className="flex items-center space-x-3 cursor-pointer">
                        <div className="relative">
                          <input
                            type="checkbox"
                            checked={selectedModelCount === availableModels.length && selectedModelCount > 0}
                            onChange={(e) => {
                              const newConfigs = { ...modelConfigs }
                              Object.keys(newConfigs).forEach((model) => {
                                newConfigs[model].selected = e.target.checked
                              })
                              updateState('modelConfigs', newConfigs)
                            }}
                            className={`w-5 h-5 rounded-md border-2 transition-all duration-300 appearance-none cursor-pointer ${
                              selectedModelCount === availableModels.length && selectedModelCount > 0
                                ? 'bg-primary border-primary shadow-sm' 
                                : 'bg-secondary/80 border-border hover:border-primary/50'
                            }`}
                          />
                          {selectedModelCount === availableModels.length && selectedModelCount > 0 && (
                            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                              <span className="text-foreground text-xs font-bold">✓</span>
                            </div>
                          )}
                        </div>
                        <span className="font-bold text-foreground group-hover:text-foreground transition-colors duration-300 text-xs tracking-wide">Select All Models</span>
                      </label>
                      <div className="flex items-center space-x-2">
                        <div className={`px-2 py-1 rounded-md text-xs font-medium transition-all duration-300 ${
                          selectedModelCount > 0 
                            ? 'bg-primary/20 text-primary border border-primary/30' 
                            : 'bg-secondary/50 text-muted-foreground border border-border/50'
                        }`}>
                          {selectedModelCount} selected
                        </div>
                        <div className={`w-2 h-2 rounded-full transition-all duration-300 ${
                          selectedModelCount > 0 
                            ? 'bg-primary shadow-md shadow-primary/25 animate-pulse' 
                            : 'bg-muted group-hover:bg-muted-foreground'
                        }`}></div>
                      </div>
                    </div>
                    {/* Quick select */}
                    <div className="mb-2 flex flex-wrap items-center gap-2">
                      <span className="text-xs text-muted-foreground">Quick select:</span>
                      <button
                        type="button"
                        onClick={() => {
                          const newConfigs = { ...modelConfigs }
                          Object.keys(newConfigs).forEach((model) => {
                            newConfigs[model] = { ...newConfigs[model], selected: RECOMMENDED_MODELS.has(model) }
                          })
                          updateState('modelConfigs', newConfigs)
                        }}
                        className="rounded-md border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-medium text-primary hover:bg-primary/20 transition-colors"
                      >
                        ★ Recommended ({availableModels.filter(m => RECOMMENDED_MODELS.has(m)).length})
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const newConfigs = { ...modelConfigs }
                          Object.keys(newConfigs).forEach((model) => {
                            newConfigs[model] = { ...newConfigs[model], selected: true }
                          })
                          updateState('modelConfigs', newConfigs)
                        }}
                        className="rounded-md border border-border px-3 py-1 text-xs font-medium text-muted-foreground hover:bg-accent transition-colors"
                      >
                        All Models
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const newConfigs = { ...modelConfigs }
                          Object.keys(newConfigs).forEach((model) => {
                            newConfigs[model] = { ...newConfigs[model], selected: false }
                          })
                          updateState('modelConfigs', newConfigs)
                        }}
                        className="rounded-md border border-border px-3 py-1 text-xs font-medium text-muted-foreground hover:bg-accent transition-colors"
                      >
                        None
                      </button>
                    </div>
                    <div className="space-y-2 p-5 bg-secondary rounded-2xl border border-border/60 hover:border-border/80 transition-all duration-300 shadow-xl hover:shadow-2xl max-h-80 overflow-y-auto w-full scrollbar-thin scrollbar-track-secondary scrollbar-thumb-muted-foreground/40 hover:scrollbar-thumb-muted-foreground/60 scrollbar-thumb-rounded-full scrollbar-track-rounded-full">
                      {(() => {
                        const renderModelCheckbox = (model: string) => (
                          <div key={model} className="group relative">
                            <label className="flex items-center justify-between p-4 bg-card rounded-xl border border-border/70 hover:border-primary/60 cursor-pointer transition-all duration-300 hover:shadow-lg w-full">
                              <div className="flex items-center space-x-3">
                                <div className="relative">
                                  <div className="relative">
                                    <input
                                      type="checkbox"
                                      checked={modelConfigs[model]?.selected || false}
                                      onChange={(e) => {
                                        updateState('modelConfigs', {
                                          ...modelConfigs,
                                          [model]: { ...modelConfigs[model], selected: e.target.checked },
                                        })
                                      }}
                                      className={`w-5 h-5 rounded-md border-2 transition-all duration-300 appearance-none cursor-pointer ${
                                        modelConfigs[model]?.selected 
                                          ? 'bg-primary border-primary shadow-md shadow-primary/25' 
                                          : 'bg-secondary/80 border-border group-hover:border-primary/50'
                                      }`}
                                    />
                                    {modelConfigs[model]?.selected && (
                                      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                                        <span className="text-foreground text-xs font-bold">✓</span>
                                      </div>
                                    )}
                                  </div>
                                </div>
                                <span className="font-medium text-foreground group-hover:text-foreground transition-colors duration-300 text-xs tracking-wide">{model}</span>
                              </div>
                              <div className={`w-2 h-2 rounded-full transition-all duration-300 ${
                                modelConfigs[model]?.selected 
                                  ? 'bg-chart-2 shadow-sm animate-pulse' 
                                  : 'bg-muted group-hover:bg-muted-foreground'
                              }`}></div>
                            </label>
                          </div>
                        )
                        const recommendedModels = availableModels.filter(m => RECOMMENDED_MODELS.has(m))
                        const advancedModels = availableModels.filter(m => !RECOMMENDED_MODELS.has(m))
                        const selectedAdvancedCount = advancedModels.filter(m => modelConfigs[m]?.selected).length
                        return (
                          <>
                            {recommendedModels.length > 0 && (
                              <div className="mb-2">
                                <span className="text-xs font-medium text-primary px-2">Recommended</span>
                              </div>
                            )}
                            {recommendedModels.map(renderModelCheckbox)}
                            {advancedModels.length > 0 && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setShowAllClassifiers(!showAllClassifiers)}
                                  className="w-full text-xs text-muted-foreground hover:text-foreground py-2 flex items-center justify-center gap-1 transition-colors"
                                >
                                  {showAllClassifiers
                                    ? 'Show less'
                                    : `Show ${advancedModels.length} more classifiers${selectedAdvancedCount > 0 ? ` (${selectedAdvancedCount} selected)` : ''}`}
                                  <span className={`transition-transform ${showAllClassifiers ? 'rotate-180' : ''}`}>▾</span>
                                </button>
                                {showAllClassifiers && advancedModels.map(renderModelCheckbox)}
                              </>
                            )}
                          </>
                        )
                      })()}
                    </div>
                    <div className="mt-4 pt-4 border-t border-border">
                      <label htmlFor="test-size" className="block text-sm font-medium text-foreground/80">
                        Test Set Size
                      </label>
                      <input
                        type="range"
                        id="test-size"
                        className="w-full h-2 bg-secondary rounded-lg appearance-none cursor-pointer"
                        min="0.1"
                        max="0.5"
                        step="0.05"
                        value={testSize}
                        onChange={(e) => updateState('testSize', Number(e.target.value))}
                      />
                      <span className="text-center block mt-1 text-muted-foreground">{Math.round(testSize * 100)}%</span>
                    </div>
                    <div className="mt-4 p-4 bg-card rounded-xl border border-border/70">
                      <p className="text-sm text-muted-foreground">
                        Reported training uses each classifier&apos;s default decision threshold. Threshold optimization is
                        not enabled in this release because selecting a cutoff requires a separate validation protocol.
                      </p>
                    </div>
                  </div>
                  <div className="lg:col-span-2 bg-secondary p-8 rounded-2xl border border-border/50 hover:border-border/70 transition-all duration-300 shadow-lg hover:shadow-xl">
                    <div className="flex items-center gap-2 mb-6">
                      <div className="w-2 h-2 bg-chart-2 rounded-full animate-pulse"></div>
                      <h3 className="font-bold text-foreground tracking-wide">2. Configure Hyperparameters</h3>
                      <div className="bg-emerald-500/20 text-emerald-400 text-xs px-2 py-1 rounded-full font-medium">
                        Model Settings
                      </div>
                    </div>
                    <div className="space-y-6">
                      {selectedModelCount === 0 ? (
                        <p className="text-muted-foreground text-center py-10">
                          Select one or more models to configure their hyperparameters.
                        </p>
                      ) : (
                        Object.keys(modelConfigs)
                          .filter((model) => modelConfigs[model].selected)
                          .map((model) => (
                            <div key={model} className="bg-card border border-border/60 rounded-2xl p-6 hover:border-border/80 transition-all duration-300 shadow-md hover:shadow-lg">
                              <div className="flex items-center gap-2 mb-4">
                                <div className="w-2 h-2 bg-chart-4 rounded-full animate-pulse"></div>
                                <h4 className="font-bold text-foreground tracking-wide">{model}</h4>
                                <div className="bg-amber-500/20 text-amber-400 text-xs px-2 py-1 rounded-full font-medium">
                                  Configuration
                                </div>
                              </div>
                              {hyperparameters[model] ? (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                  {Object.entries(hyperparameters[model]).map(([param, config]: [string, any]) => (
                                    <div key={param} className="space-y-2">
                                      <label className="block text-sm font-medium text-foreground/80">
                                        {param.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase())}
                                      </label>
                                      {config.type === 'slider' ? (
                                        <div>
                                          <input
                                            type="range"
                                            min={config.min}
                                            max={config.max}
                                            step={config.step || 1}
                                            value={modelConfigs[model]?.hyperparameters?.[param] || config.default}
                                            onChange={(e) => {
                                              const value = config.step && config.step < 1 ? parseFloat(e.target.value) : parseInt(e.target.value)
                                              updateState('modelConfigs', {
                                                ...modelConfigs,
                                                [model]: {
                                                  ...modelConfigs[model],
                                                  hyperparameters: {
                                                    ...modelConfigs[model]?.hyperparameters,
                                                    [param]: value
                                                  }
                                                }
                                              })
                                            }}
                                            className="w-full h-2 bg-secondary rounded-lg appearance-none cursor-pointer"
                                          />
                                          <div className="text-center text-sm text-muted-foreground mt-1">
                                            {modelConfigs[model]?.hyperparameters?.[param] || config.default}
                                          </div>
                                        </div>
                                      ) : config.type === 'select' ? (
                                        <select
                                          value={modelConfigs[model]?.hyperparameters?.[param] || config.default}
                                          onChange={(e) => {
                            updateState('modelConfigs', {
                              ...modelConfigs,
                              [model]: {
                                ...modelConfigs[model],
                                hyperparameters: {
                                  ...modelConfigs[model]?.hyperparameters,
                                  [param]: e.target.value
                                }
                              }
                            })
                          }}
                                          className="w-full rounded-lg p-2 bg-card/80 border border-border text-foreground"
                                        >
                                          {config.options.map((option: string) => (
                                            <option key={option} value={option}>{option}</option>
                                          ))}
                                        </select>
                                      ) : config.type === 'checkbox' ? (
                                        <label className="flex items-center space-x-2 cursor-pointer">
                                          <div className="relative">
                                            <input
                                              type="checkbox"
                                              checked={modelConfigs[model]?.hyperparameters?.[param] || config.default}
                                              onChange={(e) => {
                                                updateState('modelConfigs', {
                                                  ...modelConfigs,
                                                  [model]: {
                                                    ...modelConfigs[model],
                                                    hyperparameters: {
                                                      ...modelConfigs[model]?.hyperparameters,
                                                      [param]: e.target.checked
                                                    }
                                                  }
                                                })
                                              }}
                                              className={`h-4 w-4 rounded border-2 transition-all duration-300 appearance-none cursor-pointer ${
                                                modelConfigs[model]?.hyperparameters?.[param] || config.default
                                                  ? 'bg-chart-2 border-chart-2 shadow-sm' 
                                                  : 'bg-secondary/80 border-border hover:border-chart-2/50'
                                              }`}
                                            />
                                            {(modelConfigs[model]?.hyperparameters?.[param] || config.default) && (
                                              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                                                <span className="text-foreground text-xs font-bold">✓</span>
                                              </div>
                                            )}
                                          </div>
                                          <span className="text-sm text-foreground/80">Enable</span>
                                        </label>
                                      ) : (
                                        <input
                                          type={config.type === 'float' ? 'number' : 'text'}
                                          step={config.type === 'float' ? '0.01' : undefined}
                                          value={modelConfigs[model]?.hyperparameters?.[param] || config.default}
                                          onChange={(e) => {
                                            const value = config.type === 'float' ? parseFloat(e.target.value) : 
                                                         config.type === 'int' ? parseInt(e.target.value) : e.target.value
                                            updateState('modelConfigs', {
                                              ...modelConfigs,
                                              [model]: {
                                                ...modelConfigs[model],
                                                hyperparameters: {
                                                  ...modelConfigs[model]?.hyperparameters,
                                                  [param]: value
                                                }
                                              }
                                            })
                                          }}
                                          className="w-full rounded-lg p-2 bg-card/80 border border-border text-foreground"
                                        />
                                      )}
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <div className="space-y-3">
                                  <Skeleton className="h-4 w-3/4 bg-secondary" />
                                  <Skeleton className="h-4 w-1/2 bg-secondary" />
                                  <Skeleton className="h-4 w-2/3 bg-secondary" />
                                </div>
                              )}
                            </div>
                          ))
                      )}
                    </div>
                  </div>
                </div>
                <div className="mt-8 pt-6 border-t border-border/50">
                  <div className="flex items-center gap-3 mb-6">
                    <div className="w-3 h-3 bg-chart-2 rounded-full animate-pulse"></div>
                    <h5 className="text-lg font-semibold text-foreground/90 tracking-wide">Training Execution</h5>
                    <div className="bg-emerald-500/20 text-emerald-300 text-xs px-2 py-1 rounded-full font-medium">
                      Start Training
                    </div>
                    <div className="flex-1 h-px bg-border"></div>
                  </div>
                  <div className="text-center">
                    <button
                      onClick={runTraining}
                      disabled={isTraining || selectedModelCount === 0}
                      className="group relative bg-chart-2 hover:bg-chart-2/90 text-foreground px-8 py-4 rounded-xl font-bold transition-all duration-300 hover:shadow-xl disabled:cursor-not-allowed disabled:opacity-50 flex items-center justify-center gap-3 border border-chart-2/30 hover:border-chart-2/50 w-full max-w-sm mx-auto"
                    >
                      <div className="absolute inset-0 bg-chart-2/20 rounded-xl opacity-0 group-hover:opacity-100 transition-opacity duration-300"></div>
                      <div className="relative z-10 flex items-center gap-3">
                        <span><Rocket className="w-4 h-4 inline" /> Train Selected Models</span>
                        <span className="ml-2 hidden sm:inline-flex items-center gap-1 text-xs text-muted-foreground">
                          <kbd className="px-1.5 py-0.5 rounded border border-border bg-muted text-[10px] font-mono">Ctrl</kbd>
                          <kbd className="px-1.5 py-0.5 rounded border border-border bg-muted text-[10px] font-mono">Enter</kbd>
                        </span>
                        {isTraining && <LoadingSpinner size="sm" className="ml-3 border-white/30 border-t-white" />}
                      </div>
                    </button>
                  </div>
                  
                  {/* Training Progress Indicator */}
                  {isTraining && (
                    <div className="mt-8 max-w-lg mx-auto" role="status" aria-live="polite" aria-busy="true">
                      <div className="bg-card p-6 rounded-2xl border border-border/50 shadow-lg">
                        <div className="flex items-center gap-3 mb-4">
                          <div className="w-3 h-3 bg-primary rounded-full animate-pulse"></div>
                          <span className="font-bold text-foreground tracking-wide">Training in Progress</span>
                          <div className="ml-auto flex items-center gap-2 text-muted-foreground text-sm">
                            <Clock className="w-4 h-4" />
                            <span className="font-mono tabular-nums">{formatElapsedTime(trainingElapsed)}</span>
                          </div>
                        </div>

                        {/* Indeterminate progress bar */}
                        <div className="relative h-2 w-full overflow-hidden rounded-full bg-muted mb-4">
                          <div
                            className="absolute inset-y-0 w-1/3 rounded-full bg-primary animate-[shimmer_1.5s_ease-in-out_infinite]"
                            style={{
                              animation: "shimmer 1.5s ease-in-out infinite",
                            }}
                          />
                          <style>{`
                            @keyframes shimmer {
                              0% { left: -33%; }
                              100% { left: 100%; }
                            }
                          `}</style>
                        </div>

                        <div className="flex items-center justify-between">
                          <p className="text-sm text-foreground/80 font-medium">{displayPhase}</p>
                          <p className="text-xs text-muted-foreground">{trainingModelCountRef.current} model{trainingModelCountRef.current > 1 ? 's' : ''}</p>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </motion.div>
            )}

            {/* Tab 4: Evaluation */}
            {activeTab === 4 && (
              <motion.div
                id="tab-content-4" role="tabpanel" aria-labelledby="tab-link-4" aria-live="polite"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, ease: EASE_OUT_QUART }}
                className="bg-stone-950/60 backdrop-blur-xl border border-stone-800/50 rounded-2xl p-4 sm:p-8"
              >
                <div className="flex items-center gap-3 mb-6">
                  <div className="w-3 h-3 bg-rose-500 rounded-full animate-pulse shadow-lg shadow-rose-500/20"></div>
                  <h2 className="text-xl font-bold text-white tracking-wide">Model Evaluation & Comparison</h2>
                  <span className="bg-rose-500/10 text-rose-400 text-xs px-3 py-1 rounded-full font-medium border border-rose-500/20">
                    Results
                  </span>
                  <div className="flex-1 h-px bg-stone-800/50"></div>
                </div>
                {Object.keys(trainingResults).length === 0 ? (
                  <div className="text-center py-12">
                    <div className="bg-stone-900/60 p-8 rounded-2xl border border-stone-800/50">
                      <div className="w-16 h-16 mx-auto mb-4 bg-rose-500/10 rounded-full flex items-center justify-center">
                        <BarChart3 className="w-8 h-8 text-stone-500" />
                      </div>
                      <p className="text-stone-400 text-lg font-medium">Train a model to see evaluation results here.</p>
                      <p className="text-muted-foreground text-sm mt-2">Complete the training process to view detailed performance metrics and comparisons.</p>
                    </div>
                  </div>
                ) : (
                  <div>
                    <div>
                      <div className="flex items-center gap-3 mb-6">
                        <div className="w-4 h-4 bg-primary rounded-full animate-pulse shadow-lg"></div>
                        <h3 className="text-xl font-bold text-foreground tracking-wide">Individual Model Performance</h3>
                        <div className="bg-primary/20 text-primary text-sm px-3 py-1 rounded-full font-medium">
                          Evaluation Results
                        </div>
                        <div className="flex-1 h-px bg-border"></div>
                      </div>
                      <div className="flex flex-wrap border-b-2 border-border/50 mb-8 bg-secondary/30 p-2 rounded-t-2xl">
                        {Object.keys(trainingResults).map((model) => (
                          <button
                            key={model}
                            onClick={() => updateState('activeReportTab', model)}
                            className={`px-6 py-3 mr-3 mb-2 rounded-xl font-semibold transition-all duration-300 ${
                              activeReportTab === model
                                ? "bg-primary text-foreground shadow-lg border border-primary/50"
                                : "bg-secondary/50 text-foreground/80 hover:bg-accent/70 hover:text-foreground border border-border/30 hover:border-border/50"
                            }`}
                          >
                            {model}
                          </button>
                        ))}
                      </div>
                      {activeReportTab && trainingResults[activeReportTab] && (
                        <div className="bg-card p-8 rounded-3xl border border-border/60 hover:border-border/80 transition-all duration-500 shadow-2xl hover:shadow-xl relative overflow-hidden group">
                          <div className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-700"></div>
                          <div className="relative z-10">
                            <div className="flex items-center gap-3 mb-8">
                              <div className="w-3 h-3 bg-chart-2 rounded-full animate-pulse"></div>
                              <h4 className="text-2xl font-bold text-foreground tracking-wide">{activeReportTab} Results</h4>
                              <div className="bg-emerald-500/20 text-emerald-400 text-sm px-3 py-1 rounded-full font-medium">
                                Model Performance
                              </div>
                              <div className="flex-1 h-px bg-border"></div>
                            </div>
                            
                            {/* Performance Metrics - Prominently at Top */}
                            <div className="mb-8">
                              <div className="text-center mb-8 p-6 bg-chart-2/10 rounded-2xl border border-chart-2/20">
                                <div className="text-sm font-medium text-muted-foreground mb-2">Overall Model Accuracy</div>
                                <div className="text-5xl font-bold text-emerald-400 mb-2">
                                  {((trainingResults[activeReportTab].metrics?.accuracy || 0) * 100).toFixed(1)}%
                                </div>
                                <div className="text-sm text-muted-foreground">Training Results</div>
                              </div>
                              
                              {/* Detailed Metrics Grid */}
                              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4 mb-8">
                                <div className="bg-secondary/50 p-4 rounded-xl border border-border/30 text-center">
                                  <div className="text-sm font-medium text-foreground/80 mb-1">Precision</div>
                                  <div className="text-xl font-bold text-destructive">
                                    {(trainingResults[activeReportTab].metrics?.['weighted avg']?.['precision'] || 0).toFixed(3)}
                                  </div>
                                </div>
                                <div className="bg-secondary/50 p-4 rounded-xl border border-border/30 text-center">
                                  <div className="text-sm font-medium text-foreground/80 mb-1">Recall</div>
                                  <div className="text-xl font-bold text-emerald-400">
                                    {(trainingResults[activeReportTab].metrics?.['weighted avg']?.['recall'] || 0).toFixed(3)}
                                  </div>
                                </div>
                                <div className="bg-secondary/50 p-4 rounded-xl border border-border/30 text-center">
                                  <div className="text-sm font-medium text-foreground/80 mb-1">F1-Score</div>
                                  <div className="text-xl font-bold text-primary">
                                    {(trainingResults[activeReportTab].metrics?.['weighted avg']?.['f1-score'] || 0).toFixed(3)}
                                  </div>
                                </div>
                                {trainingResults[activeReportTab].plots?.roc && (
                                  <div className="bg-secondary/50 p-4 rounded-xl border border-border/30 text-center">
                                    <div className="text-sm font-medium text-foreground/80 mb-1">AUC</div>
                                    <div className="text-xl font-bold text-amber-400">
                                      {(trainingResults[activeReportTab].plots.roc.auc || 0).toFixed(3)}
                                    </div>
                                  </div>
                                )}
                                <div className="bg-secondary/50 p-4 rounded-xl border border-border/30 text-center">
                                  <div className="text-sm font-medium text-foreground/80 mb-1">Balanced Accuracy</div>
                                  <div className="text-xl font-bold text-cyan-400">
                                    {(trainingResults[activeReportTab].metrics?.balanced_accuracy ?? 0).toFixed(3)}
                                  </div>
                                </div>
                                <div className="bg-secondary/50 p-4 rounded-xl border border-border/30 text-center">
                                  <div className="text-sm font-medium text-foreground/80 mb-1">MCC</div>
                                  <div className="text-xl font-bold text-violet-400">
                                    {(trainingResults[activeReportTab].metrics?.mcc ?? 0).toFixed(3)}
                                  </div>
                                </div>
                              </div>
                            </div>
                            
                            {/* Action Buttons Section */}
                            <div className="mb-8 pt-6 border-t border-border/50">
                              <div className="flex items-center gap-3 mb-6">
                                <div className="w-3 h-3 bg-chart-2 rounded-full animate-pulse"></div>
                                <h5 className="text-lg font-semibold text-foreground/90 tracking-wide">Export Options</h5>
                                <div className="bg-emerald-500/20 text-emerald-300 text-xs px-2 py-1 rounded-full font-medium">
                                  Download Results
                                </div>
                                <div className="flex-1 h-px bg-border"></div>
                              </div>
                              
                              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                                <button 
                                  onClick={() => handleDownload(`/api/download-model/${activeReportTab}`, `${activeReportTab}_model.pkl`, 'model')}
                                  className="group relative bg-chart-2 hover:bg-chart-2/90 text-foreground px-6 py-4 rounded-xl font-medium transition-all duration-300 hover:shadow-xl flex items-center justify-center gap-3 border border-chart-2/30 hover:border-chart-2/50"
                                >
                                  <div className="absolute inset-0 bg-chart-2/20 rounded-xl opacity-0 group-hover:opacity-100 transition-opacity duration-300"></div>
                                  <div className="relative z-10 flex items-center gap-3">
                                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                                    </svg>
                                    <span>Download Model</span>
                                  </div>
                                </button>
                                
                                <button 
                                  onClick={() => handleDownload(`/api/download-report/${activeReportTab}`, `${activeReportTab}_report.html`, 'report')}
                                  className="group relative bg-primary text-foreground px-6 py-4 rounded-xl font-medium transition-all duration-300 hover:shadow-xl flex items-center justify-center gap-3 border border-primary/30 hover:border-primary/50"
                                >
                                  <div className="absolute inset-0 bg-primary/20 rounded-xl opacity-0 group-hover:opacity-100 transition-opacity duration-300"></div>
                                  <div className="relative z-10 flex items-center gap-3">
                                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                                    </svg>
                                    <span>Download HTML Report</span>
                                  </div>
                                </button>
                                
                                {/* Hyperparameter Tuning Button - Only show if hyperparameters are available */}
                                {hyperparameters[activeReportTab] && Object.keys(hyperparameters[activeReportTab]).length > 0 && (
                                  <button 
                                    onClick={() => handleStartTuning(activeReportTab)}
                                    disabled={tuningStatus[activeReportTab] === 'running'}
                                    className="group relative bg-primary hover:bg-primary/90 text-foreground px-6 py-4 rounded-xl font-medium transition-all duration-300 hover:shadow-xl disabled:cursor-not-allowed disabled:opacity-50 flex items-center justify-center gap-3 border border-primary/30 hover:border-primary/50"
                                  >
                                    <div className="absolute inset-0 bg-primary/20 rounded-xl opacity-0 group-hover:opacity-100 transition-opacity duration-300"></div>
                                    <div className="relative z-10 flex items-center gap-3">
                                      {tuningStatus[activeReportTab] === 'running' ? (
                                        <>
                                          <LoadingSpinner size="sm" />
                                          <span>Tuning...</span>
                                        </>
                                      ) : (
                                        <>
                                          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                                          </svg>
                                          <span>Start Hyperparameter Tuning</span>
                                        </>
                                      )}
                                    </div>
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                          
                          {/* Charts Section */}
                          <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-6">
                            {/* Confusion Matrix */}
                            {trainingResults[activeReportTab].plots?.confusion_matrix && (
                              <div className="group">
                                <div className="flex items-center gap-3 mb-4">
                                  <div className="w-3 h-3 bg-primary rounded-full animate-pulse"></div>
                                  <h5 className="text-lg font-semibold text-foreground/90 tracking-wide">Confusion Matrix</h5>
                                  <div className="flex-1 h-px bg-border"></div>
                                </div>
                                <div className="bg-card p-6 rounded-2xl border border-border/50 hover:border-border/70 transition-all duration-500 shadow-xl hover:shadow-2xl relative overflow-hidden transform">
                                  <div className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-700"></div>
                                  <div className="relative z-10">
                                    <canvas 
                                      id={`cm-chart-${activeReportTab}`}
                                      className="w-full h-80 transition-all duration-300"
                                      style={{ filter: 'drop-shadow(0 4px 12px rgba(0,0,0,0.3))' }}
                                    ></canvas>
                                  </div>
                                  <div className="absolute top-4 right-4 opacity-0 group-hover:opacity-100 transition-opacity duration-300">
                                    <div className="bg-black/20 rounded-lg px-3 py-1 text-xs text-foreground/80">
                                      Classification Accuracy
                                    </div>
                                  </div>
                                  {/* Chart loading skeleton - shown until chart renders */}
                                  <div className="absolute inset-8 flex items-center justify-center z-0">
                                    <div className="animate-pulse w-full h-full bg-secondary/50 rounded-lg"></div>
                                  </div>
                                </div>
                              </div>
                            )}
                            
                            {/* ROC Curve */}
                            {trainingResults[activeReportTab].plots?.roc && (
                              <div className="group">
                                <div className="flex items-center gap-3 mb-4">
                                  <div className="w-3 h-3 bg-primary rounded-full animate-pulse"></div>
                                  <h5 className="text-lg font-semibold text-foreground/90 tracking-wide">ROC Curve</h5>
                                  <div className="bg-primary/20 text-primary text-xs px-2 py-1 rounded-full font-medium">
                                    AUC: {trainingResults[activeReportTab].plots.roc.auc?.toFixed(3) || 'N/A'}
                                  </div>
                                  <div className="flex-1 h-px bg-border"></div>
                                </div>
                                <div className="bg-card p-8 rounded-2xl border border-border/50 hover:border-border/70 transition-all duration-500 shadow-xl hover:shadow-2xl relative overflow-hidden transform">
                                  <div className="absolute inset-0 bg-primary/5 opacity-0 group-hover:opacity-100 transition-opacity duration-700"></div>
                                  <div className="relative z-10">
                                    <canvas 
                                      id={`roc-chart-${activeReportTab}`}
                                      className="w-full h-96 sm:h-[28rem] md:h-[32rem] lg:h-[36rem] xl:h-[40rem] transition-all duration-300"
                                      style={{ filter: 'drop-shadow(0 4px 12px rgba(0,0,0,0.3))' }}
                                    ></canvas>
                                  </div>
                                  <div className="absolute top-4 right-4 opacity-0 group-hover:opacity-100 transition-opacity duration-300">
                                    <div className="bg-black/20 rounded-lg px-3 py-1 text-xs text-foreground/80">
                                      Perfect Classifier Line
                                    </div>
                                  </div>
                                  {/* Chart loading skeleton - shown until chart renders */}
                                  <div className="absolute inset-6 flex items-center justify-center z-0">
                                    <div className="animate-pulse w-full h-full bg-secondary/50 rounded-lg"></div>
                                  </div>
                                </div>
                              </div>
                            )}
                            
                            {/* Feature Importance */}
                            {trainingResults[activeReportTab].plots?.feature_importance && (
                              <div className="group">
                                <div className="flex items-center gap-3 mb-4">
                                  <div className="w-3 h-3 bg-primary rounded-full animate-pulse"></div>
                                  <h5 className="text-lg font-semibold text-foreground/90 tracking-wide">Feature Importance</h5>
                                  <div className="bg-primary/20 text-primary text-xs px-2 py-1 rounded-full font-medium">
                                    Top Features
                                  </div>
                                  <div className="flex-1 h-px bg-border"></div>
                                </div>
                                <div className="bg-card p-6 rounded-2xl border border-border/50 hover:border-border/70 transition-all duration-500 shadow-xl hover:shadow-2xl relative overflow-hidden transform">
                                  <div className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-700"></div>
                                  <div className="relative z-10">
                                    <canvas 
                                      id={`fi-chart-${activeReportTab}`}
                                      className="w-full h-80 transition-all duration-300"
                                      style={{ filter: 'drop-shadow(0 4px 12px rgba(0,0,0,0.3))' }}
                                    ></canvas>
                                  </div>
                                  <div className="absolute top-4 right-4 opacity-0 group-hover:opacity-100 transition-opacity duration-300">
                                    <div className="bg-black/20 rounded-lg px-3 py-1 text-xs text-foreground/80">
                                      Most Influential
                                    </div>
                                  </div>
                                  {/* Chart loading skeleton - shown until chart renders */}
                                  <div className="absolute inset-6 flex items-center justify-center z-0">
                                    <div className="animate-pulse w-full h-full bg-secondary/50 rounded-lg"></div>
                                  </div>
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>


                    {Object.keys(trainingResults).length > 1 && (
                      <div className="mt-12 border-t-2 border-border/50 pt-8">
                        <div className="flex items-center gap-3 mb-6">
                          <div className="w-4 h-4 bg-chart-4 rounded-full animate-pulse shadow-lg"></div>
                          <h3 className="text-2xl font-bold text-foreground tracking-wide">Side-by-Side Metrics</h3>
                          <div className="bg-amber-500/20 text-amber-400 text-sm px-3 py-1 rounded-full font-medium">
                            Model Comparison
                          </div>
                          <div className="flex-1 h-px bg-border"></div>
                        </div>
                        <div className="bg-card p-6 rounded-2xl border border-border/50 shadow-xl overflow-hidden">
                          <div className="overflow-x-auto">
                            <table className="w-full text-sm text-foreground/80 border border-border/50 rounded-xl overflow-hidden">
                              <thead className="bg-secondary">
                                <tr>
                                  <th className="px-6 py-4 text-left font-semibold text-foreground/90 border-b border-border/50">
                                    Model
                                  </th>
                                  <th className="px-6 py-4 text-center font-semibold text-foreground/90 border-b border-border/50">
                                    Accuracy
                                  </th>
                                  <th className="px-6 py-4 text-center font-semibold text-foreground/90 border-b border-border/50">
                                    Precision
                                  </th>
                                  <th className="px-6 py-4 text-center font-semibold text-foreground/90 border-b border-border/50">
                                    Recall
                                  </th>
                                  <th className="px-6 py-4 text-center font-semibold text-foreground/90 border-b border-border/50">
                                    F1-Score
                                  </th>
                                  <th className="px-6 py-4 text-center font-semibold text-foreground/90 border-b border-border/50">
                                    Balanced Accuracy
                                  </th>
                                  <th className="px-6 py-4 text-center font-semibold text-foreground/90 border-b border-border/50">
                                    MCC
                                  </th>
                                </tr>
                              </thead>
                            <tbody>
                              {(() => {
                                // Calculate highest scores for highlighting
                                const models = Object.entries(trainingResults as Record<string, any>).filter(
                                  ([_, result]: [string, any]) => !result?.error
                                );
                                const highestScores = {
                                  accuracy: Math.max(...models.map(([_, result]) => result.metrics?.accuracy || 0)),
                                  precision: Math.max(...models.map(([_, result]) => result.metrics?.['weighted avg']?.['precision'] || 0)),
                                  recall: Math.max(...models.map(([_, result]) => result.metrics?.['weighted avg']?.['recall'] || 0)),
                                  f1: Math.max(...models.map(([_, result]) => result.metrics?.['weighted avg']?.['f1-score'] || 0)),
                                  balanced_accuracy: Math.max(...models.map(([_, result]) => result.metrics?.balanced_accuracy || 0)),
                                  mcc: Math.max(...models.map(([_, result]) => result.metrics?.mcc || 0))
                                };
                                
                                return models.map(([model, result]) => {
                                  const accuracy = result.metrics?.accuracy;
                                  const precision = result.metrics?.['weighted avg']?.['precision'];
                                  const recall = result.metrics?.['weighted avg']?.['recall'];
                                  const f1 = result.metrics?.['weighted avg']?.['f1-score'];
                                  const balancedAccuracy = result.metrics?.balanced_accuracy;
                                  const mcc = result.metrics?.mcc;
                                  
                                  return (
                                    <tr key={model} className="border-b border-border/30 hover:bg-secondary/40 transition-colors duration-200">
                                      <td className="px-6 py-4 font-medium text-foreground">
                                        {model}
                                      </td>
                                      <td className={`px-6 py-4 text-center font-mono ${
                                        accuracy === highestScores.accuracy && accuracy > 0 
                                          ? 'text-emerald-400' 
                                          : 'text-destructive'
                                      }`}>
                                        {accuracy?.toFixed(3) || "N/A"}
                                      </td>
                                      <td className={`px-6 py-4 text-center font-mono ${
                                        precision === highestScores.precision && precision > 0 
                                          ? 'text-emerald-400' 
                                          : 'text-destructive'
                                      }`}>
                                        {precision?.toFixed(3) || "N/A"}
                                      </td>
                                      <td className={`px-6 py-4 text-center font-mono ${
                                        recall === highestScores.recall && recall > 0 
                                          ? 'text-emerald-400' 
                                          : 'text-destructive'
                                      }`}>
                                        {recall?.toFixed(3) || "N/A"}
                                      </td>
                                      <td className={`px-6 py-4 text-center font-mono ${
                                        f1 === highestScores.f1 && f1 > 0 
                                          ? 'text-emerald-400' 
                                          : 'text-destructive'
                                      }`}>
                                        {f1?.toFixed(3) || "N/A"}
                                      </td>
                                      <td className={`px-6 py-4 text-center font-mono ${
                                        balancedAccuracy === highestScores.balanced_accuracy && balancedAccuracy > 0
                                          ? 'text-emerald-400'
                                          : 'text-destructive'
                                      }`}>
                                        {balancedAccuracy?.toFixed(3) || "N/A"}
                                      </td>
                                      <td className={`px-6 py-4 text-center font-mono ${
                                        mcc === highestScores.mcc && mcc > 0
                                          ? 'text-emerald-400'
                                          : 'text-destructive'
                                      }`}>
                                        {mcc?.toFixed(3) || "N/A"}
                                      </td>
                                    </tr>
                                  );
                                });
                              })()}
                            </tbody>
                            </table>
                          </div>
                        </div>
                        
                        {/* Model Comparison ROC Chart */}
                        <div className="mt-8 group">
                          <div className="flex items-center gap-3 mb-6">
                            <div className="w-4 h-4 bg-primary rounded-full animate-pulse shadow-lg"></div>
                            <h4 className="text-2xl font-bold text-foreground tracking-wide">ROC Curve Comparison</h4>
                            <div className="bg-primary/20 text-primary text-sm px-3 py-1 rounded-full font-medium">
                              {Object.keys(trainingResults).length} models
                            </div>
                            <div className="flex-1 h-px bg-border"></div>
                          </div>
                          <div className="bg-card p-8 rounded-3xl border border-border/50 hover:border-border/70 transition-all duration-500 shadow-2xl hover:shadow-xl relative overflow-hidden transform">
                            <div className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-700"></div>
                            <div className="relative z-10">
                              <canvas 
                                id="overlay-roc-chart"
                                className="w-full h-96 transition-all duration-300"
                                style={{ filter: 'drop-shadow(0 4px 12px rgba(0,0,0,0.3))' }}
                              ></canvas>
                            </div>
                            <div className="absolute top-4 right-4 opacity-0 group-hover:opacity-100 transition-opacity duration-300">
                              <div className="bg-black/20 rounded-lg px-3 py-1 text-xs text-foreground/80">
                                Model Performance Comparison
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                    

                  </div>
                )}
              </motion.div>
            )}

            {/* Tab 5: Tuned Results */}
            {activeTab === 5 && (
              <motion.div
                id="tab-content-5" role="tabpanel" aria-labelledby="tab-link-5"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, ease: EASE_OUT_QUART }}
                className="bg-stone-950/60 backdrop-blur-xl border border-stone-800/50 rounded-2xl p-4 sm:p-8"
              >
                <div className="flex items-center gap-3 mb-6">
                  <div className="w-3 h-3 bg-rose-500 rounded-full animate-pulse shadow-lg shadow-rose-500/20"></div>
                  <h2 className="text-xl font-bold text-white tracking-wide">Hyperparameter Tuning Results</h2>
                  <span className="bg-rose-500/10 text-rose-400 text-xs px-3 py-1 rounded-full font-medium border border-rose-500/20">
                    Optimized
                  </span>
                  <div className="flex-1 h-px bg-stone-800/50"></div>
                </div>
                {Object.keys(tuningResults).length === 0 ? (
                  <div className="text-center py-12">
                    <div className="bg-stone-900/60 p-8 rounded-2xl border border-stone-800/50">
                      <Sparkles className="w-8 h-8 text-stone-500 mx-auto mb-3" />
                      <p className="text-stone-400">Run hyperparameter tuning to see optimized results here.</p>
                    </div>
                  </div>
                ) : (
                  <div>
                    <div>
                      <h3 className="text-lg font-semibold text-stone-300 mb-3">Tuned Model Performance</h3>
                      <div className="flex flex-wrap gap-2 mb-6">
                        {Object.keys(tuningResults).map((model) => (
                          <button
                            key={model}
                            onClick={() => updateState('activeTuningTab', model)}
                            className={cn(
                              "px-4 py-2 rounded-xl text-sm font-medium transition-all duration-300 border",
                              activeTuningTab === model
                                ? "bg-rose-500/15 border-rose-500/30 text-rose-400"
                                : "border-stone-800/50 text-stone-400 hover:text-stone-200 hover:bg-stone-800/50"
                            )}
                          >
                            {model}
                          </button>
                        ))}
                      </div>
                      {(() => {
                        const currentTab = activeTuningTab || Object.keys(tuningResults)[0]
                        return currentTab && tuningResults[currentTab] && (
                        <div className="bg-secondary/50 p-6 rounded-lg">
                          <h4 className="font-semibold text-foreground mb-6">{currentTab} Tuning Results</h4>
                          
                          {/* Professional OCD-Style Layout */}
                          <div className="space-y-8">
                            
                            {/* Best Parameters Section */}
                            {/* Performance Metrics - Prominently at Top */}
                            {tuningResults[currentTab].metrics && (
                              <div className="group mb-8">
                                <div className="flex items-center gap-3 mb-6">
                                  <div className="w-4 h-4 bg-chart-4 rounded-full animate-pulse shadow-lg"></div>
                                  <h4 className="text-2xl font-bold text-foreground tracking-wide">Performance Metrics</h4>
                                  <div className="bg-amber-500/20 text-amber-400 text-sm px-3 py-1 rounded-full font-medium">
                                    Tuned Results
                                  </div>
                                  <div className="flex-1 h-px bg-border"></div>
                                </div>
                                <div className="bg-card p-8 rounded-3xl border border-border/60 hover:border-border/80 transition-all duration-500 shadow-2xl hover:shadow-xl relative overflow-hidden transform">
                                  <div className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-700"></div>
                                  <div className="relative z-10">
                                    {/* Overall Accuracy - Prominent Display */}
                                    <div className="text-center mb-8 p-6 bg-chart-2/10 rounded-2xl border border-chart-2/20">
                                      <div className="text-sm font-medium text-muted-foreground mb-2">Overall Model Accuracy</div>
                                      <div className="text-5xl font-bold text-emerald-400 mb-2">
                                        {(tuningResults[currentTab].metrics.accuracy * 100).toFixed(1)}%
                                      </div>
                                      <div className="text-sm text-muted-foreground">After Hyperparameter Tuning</div>
                                    </div>
                                    
                                    <div className="grid grid-cols-2 gap-4 mb-6">
                                      <div className="bg-secondary/50 p-4 rounded-xl border border-border/30 text-center">
                                        <div className="text-sm font-medium text-foreground/80 mb-1">Balanced Accuracy</div>
                                        <div className="text-xl font-bold text-cyan-400">{(tuningResults[currentTab].metrics.balanced_accuracy ?? 0).toFixed(3)}</div>
                                      </div>
                                      <div className="bg-secondary/50 p-4 rounded-xl border border-border/30 text-center">
                                        <div className="text-sm font-medium text-foreground/80 mb-1">MCC</div>
                                        <div className="text-xl font-bold text-violet-400">{(tuningResults[currentTab].metrics.mcc ?? 0).toFixed(3)}</div>
                                      </div>
                                    </div>

                                    {/* Detailed Metrics Table */}
                                    <div className="overflow-x-auto">
                                      <table className="w-full text-sm text-foreground/80 border border-border/50 rounded-xl overflow-hidden">
                                        <thead className="bg-secondary">
                                          <tr>
                                            <th className="px-6 py-4 text-left font-semibold text-foreground/90 border-b border-border/50">Class</th>
                                            <th className="px-6 py-4 text-center font-semibold text-foreground/90 border-b border-border/50">Precision</th>
                                            <th className="px-6 py-4 text-center font-semibold text-foreground/90 border-b border-border/50">Recall</th>
                                            <th className="px-6 py-4 text-center font-semibold text-foreground/90 border-b border-border/50">F1-Score</th>
                                            <th className="px-6 py-4 text-center font-semibold text-foreground/90 border-b border-border/50">Support</th>
                                          </tr>
                                        </thead>
                                        <tbody>
                                          {Object.entries(tuningResults[currentTab].metrics).filter(([className, metrics]: [string, any]) => {
                                            return !['accuracy', 'balanced_accuracy', 'mcc', 'macro avg', 'weighted avg'].includes(className)
                                          }).map(([className, metrics]: [string, any]) => {
                                            return (
                                              <tr key={className} className="border-b border-border/30 hover:bg-secondary/40 transition-colors duration-200">
                                                <td className="px-6 py-4 font-medium text-foreground">{className}</td>
                                                <td className="px-6 py-4 text-center font-mono text-destructive">{metrics.precision?.toFixed(3) || 'N/A'}</td>
                                                <td className="px-6 py-4 text-center font-mono text-emerald-400">{metrics.recall?.toFixed(3) || 'N/A'}</td>
                                                <td className="px-6 py-4 text-center font-mono text-primary">{metrics['f1-score']?.toFixed(3) || 'N/A'}</td>
                                                <td className="px-6 py-4 text-center font-mono text-foreground/80">{metrics.support || 'N/A'}</td>
                                              </tr>
                                            )
                                          })}
                                        </tbody>
                                      </table>
                                    </div>
                                  </div>
                                </div>
                              </div>
                            )}

                            {/* Best Hyperparameters */}
                            {tuningResults[currentTab].best_params && (
                              <div className="bg-card p-6 rounded-2xl border border-border/50 shadow-xl mb-8">
                                <div className="flex items-center gap-3 mb-4">
                                  <div className="w-3 h-3 bg-chart-2 rounded-full animate-pulse"></div>
                                  <h5 className="text-lg font-semibold text-foreground/90 tracking-wide">Best Hyperparameters Found</h5>
                                  <div className="flex-1 h-px bg-border"></div>
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                                  {Object.entries(tuningResults[currentTab].best_params).map(([param, value]) => (
                                    <div key={param} className="bg-secondary/50 p-4 rounded-xl border border-border/30">
                                      <div className="text-sm font-medium text-foreground/80 mb-1">{param}</div>
                                      <div className="text-foreground font-semibold">{JSON.stringify(value)}</div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}

                            {/* Single Column: Confusion Matrix and Feature Importance Side-by-Side */}
                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
                              
                              {/* Confusion Matrix */}
                              {tuningResults[currentTab].confusion_matrix && (
                                <div className="group">
                                  <div className="flex items-center gap-3 mb-4">
                                    <div className="w-3 h-3 bg-primary rounded-full animate-pulse"></div>
                                    <h5 className="text-lg font-semibold text-foreground/90 tracking-wide">Confusion Matrix</h5>
                                    <div className="flex-1 h-px bg-border"></div>
                                  </div>
                                  <div className="bg-card p-6 rounded-2xl border border-border/50 hover:border-border/70 transition-all duration-500 shadow-xl hover:shadow-2xl relative overflow-hidden transform">
                                    <div className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-700"></div>
                                    <div className="relative z-10">
                                      <canvas 
                                        id={`tuned-cm-chart-${currentTab}`} 
                                        className="w-full h-80 transition-all duration-300"
                                        style={{ filter: 'drop-shadow(0 4px 12px rgba(0,0,0,0.3))' }}
                                      ></canvas>
                                    </div>
                                    <div className="absolute top-4 right-4 opacity-0 group-hover:opacity-100 transition-opacity duration-300">
                                      <div className="bg-black/20 rounded-lg px-3 py-1 text-xs text-foreground/80">
                                        Classification Accuracy
                                      </div>
                                    </div>
                                  </div>
                                </div>
                              )}
                              
                              {/* Feature Importance */}
                              {tuningResults[currentTab].feature_importance && (
                                <div className="group">
                                  <div className="flex items-center gap-3 mb-4">
                                    <div className="w-3 h-3 bg-primary rounded-full animate-pulse"></div>
                                    <h5 className="text-lg font-semibold text-foreground/90 tracking-wide">Feature Importance</h5>
                                    <div className="bg-primary/20 text-primary text-xs px-2 py-1 rounded-full font-medium">
                                      Top Features
                                    </div>
                                    <div className="flex-1 h-px bg-border"></div>
                                  </div>
                                  <div className="bg-card p-6 rounded-2xl border border-border/50 hover:border-border/70 transition-all duration-500 shadow-xl hover:shadow-2xl relative overflow-hidden transform">
                                    <div className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-700"></div>
                                    <div className="relative z-10">
                                      <canvas 
                                        id={`tuned-fi-chart-${currentTab}`} 
                                        className="w-full h-80 transition-all duration-300"
                                        style={{ filter: 'drop-shadow(0 4px 12px rgba(0,0,0,0.3))' }}
                                      ></canvas>
                                    </div>
                                    <div className="absolute top-4 right-4 opacity-0 group-hover:opacity-100 transition-opacity duration-300">
                                      <div className="bg-black/20 rounded-lg px-3 py-1 text-xs text-foreground/80">
                                        Most Influential
                                      </div>
                                    </div>
                                  </div>
                                </div>
                              )}
                            </div>

                            {/* ROC Curve - Two Column Span */}
                            {tuningResults[currentTab].roc_data && (
                              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                                <div className="group lg:col-span-2">
                                  <div className="flex items-center gap-3 mb-4">
                                    <div className="w-3 h-3 bg-primary rounded-full animate-pulse"></div>
                                    <h5 className="text-lg font-semibold text-foreground/90 tracking-wide">ROC Curve</h5>
                                    <div className="bg-primary/20 text-primary text-xs px-2 py-1 rounded-full font-medium">
                                      AUC: {tuningResults[currentTab].roc_data.auc?.toFixed(3) || 'N/A'}
                                    </div>
                                    <div className="flex-1 h-px bg-border"></div>
                                  </div>
                                  <div className="bg-card p-8 rounded-2xl border border-border/50 hover:border-border/70 transition-all duration-500 shadow-xl hover:shadow-2xl relative overflow-hidden transform">
                                    <div className="absolute inset-0 bg-primary/5 opacity-0 group-hover:opacity-100 transition-opacity duration-700"></div>
                                    <div className="relative z-10">
                                      <canvas 
                                        id={`tuned-roc-chart-${currentTab}`} 
                                        className="w-full h-96 transition-all duration-300"
                                        style={{ filter: 'drop-shadow(0 4px 12px rgba(0,0,0,0.3))' }}
                                      ></canvas>
                                    </div>
                                    <div className="absolute top-4 right-4 opacity-0 group-hover:opacity-100 transition-opacity duration-300">
                                      <div className="bg-black/20 rounded-lg px-3 py-1 text-xs text-foreground/80">
                                        Perfect Classifier Line
                                      </div>
                                    </div>
                                  </div>
                                </div>
                              </div>
                            )}

                            {/* Download Buttons Section */}
                            <div className="mt-8 pt-6 border-t border-border/50">
                              <div className="flex items-center gap-3 mb-6">
                                <div className="w-3 h-3 bg-chart-2 rounded-full animate-pulse"></div>
                                <h5 className="text-lg font-semibold text-foreground/90 tracking-wide">Export Options</h5>
                                <div className="bg-emerald-500/20 text-emerald-300 text-xs px-2 py-1 rounded-full font-medium">
                                  Download Results
                                </div>
                                <div className="flex-1 h-px bg-border"></div>
                              </div>
                              
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                {/* Download Tuned Model Button */}
                                <button
                                  onClick={handleDownloadTunedModel}
                                  disabled={downloadingTunedModel}
                                  className="group relative bg-chart-2 hover:bg-chart-2/90 text-foreground px-6 py-4 rounded-xl font-medium transition-all duration-300 hover:shadow-xl disabled:cursor-not-allowed disabled:opacity-50 flex items-center justify-center gap-3 border border-chart-2/30 hover:border-chart-2/50"
                                >
                                  <div className="absolute inset-0 bg-chart-2/20 rounded-xl opacity-0 group-hover:opacity-100 transition-opacity duration-300"></div>
                                  <div className="relative z-10 flex items-center gap-3">
                                    {downloadingTunedModel ? (
                                      <>
                                        <LoadingSpinner size="sm" />
                                        <span>Preparing Download...</span>
                                      </>
                                    ) : (
                                      <>
                                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                                        </svg>
                                        <span>Download Tuned Model</span>
                                      </>
                                    )}
                                  </div>
                                </button>

                                {/* Download HTML Report Button */}
                                <button
                                  onClick={handleDownloadTuningReport}
                                  disabled={downloadingTuningReport}
                                  className="group relative bg-primary text-foreground px-6 py-4 rounded-xl font-medium transition-all duration-300 hover:shadow-xl disabled:cursor-not-allowed disabled:opacity-50 flex items-center justify-center gap-3 border border-primary/30 hover:border-primary/50"
                                >
                                  <div className="absolute inset-0 bg-primary/20 rounded-xl opacity-0 group-hover:opacity-100 transition-opacity duration-300"></div>
                                  <div className="relative z-10 flex items-center gap-3">
                                    {downloadingTuningReport ? (
                                      <>
                                        <LoadingSpinner size="sm" />
                                        <span>Generating Report...</span>
                                      </>
                                    ) : (
                                      <>
                                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                                        </svg>
                                        <span>Download HTML Report</span>
                                      </>
                                    )}
                                  </div>
                                </button>
                              </div>
                            </div>


                          </div>
                        </div>
                        )
                      })()}

                    </div>
                    
                    {/* Tuning Comparison Table */}
                    {Object.keys(tuningResults).length > 1 && (
                      <div className="mt-12 border-t-2 border-border pt-8">
                        <h3 className="text-xl font-medium text-foreground/90 mb-3">Tuning Results Comparison</h3>
                        <div className="overflow-x-auto">
                          <table className="w-full text-sm text-foreground/80 border border-border/50 rounded-xl overflow-hidden">
                            <thead className="bg-secondary">
                              <tr>
                                <th className="px-6 py-4 text-left font-semibold text-foreground/90 border-b border-border/50">
                                  Model
                                </th>
                                <th className="px-6 py-4 text-center font-semibold text-foreground/90 border-b border-border/50">
                                  Best Score
                                </th>
                                <th className="px-6 py-4 text-center font-semibold text-foreground/90 border-b border-border/50">
                                  CV Score
                                </th>
                                <th className="px-6 py-4 text-center font-semibold text-foreground/90 border-b border-border/50">
                                  Improvement
                                </th>
                              </tr>
                            </thead>
                            <tbody>
                              {Object.entries(tuningResults as Record<string, any>).map(([model, result]: [string, any]) => (
                                <tr key={model} className="border-b border-border/30 hover:bg-secondary/40 transition-colors duration-200">
                                  <td className="px-6 py-4 font-medium text-foreground">
                                    {model}
                                  </td>
                                  <td className="px-6 py-4 text-center font-mono text-destructive">
                                    {result.best_score?.toFixed(3) || "N/A"}
                                  </td>
                                  <td className="px-6 py-4 text-center font-mono text-emerald-400">
                                    {result.cv_score?.toFixed(3) || "N/A"}
                                  </td>
                                  <td className="px-6 py-4 text-center font-mono text-primary">
                                    {result.improvement ? `+${(result.improvement * 100).toFixed(1)}%` : "N/A"}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                        
                        {/* Tuning Comparison ROC Chart */}
                         <div className="mt-8 group">
                           <h4 className="text-lg font-medium text-foreground/90 mb-4 flex items-center gap-3">
                             <span className="w-3 h-3 bg-primary rounded-full"></span>
                             Tuned Models ROC Curve Comparison
                             <span className="text-sm text-muted-foreground font-normal">({Object.keys(tuningResults).length} models)</span>
                           </h4>
                           <div className="bg-card p-8 rounded-2xl border border-border/50 hover:border-border/50 transition-all duration-300 shadow-xl hover:shadow-2xl relative overflow-hidden">
                             <div className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-500"></div>
                             <canvas 
                               id="tuned-overlay-roc-chart"
                               className="w-full h-96 relative z-10"
                             ></canvas>
                           </div>
                         </div>
                      </div>
                    )}
                  </div>
                )}
              </motion.div>
            )}
          </main>
        </motion.div>
      </div>

      {/* Changelog Modal */}
      {changelogModalOpen && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4"
          style={{ backgroundColor: "rgba(0, 0, 0, 0.8)", backdropFilter: "blur(8px)" }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-stone-950/90 backdrop-blur-xl border border-stone-800/50 rounded-2xl w-full max-w-2xl max-h-[80vh] flex flex-col shadow-2xl"
          >
            <div className="flex justify-between items-center p-4 border-b border-stone-800/50 flex-shrink-0">
              <h2 className="text-2xl font-bold text-white">Changelog</h2>
              <button onClick={() => updateState('changelogModalOpen', false)} className="text-2xl text-stone-500 hover:text-stone-300 transition-colors">
                ×
              </button>
            </div>
            <div className="p-6 overflow-y-auto space-y-2">
              {changelogContent ? parseChangelogText(changelogContent) : <p className="text-stone-500 text-center">Loading changelog...</p>}
            </div>
          </motion.div>
        </div>
      )}
    </>
  )
}
