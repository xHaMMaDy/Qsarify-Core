"use client"

import type React from "react"
import { useEffect, useState, useRef } from "react"
import { toast } from "sonner"
import Link from "next/link"
import {
  Brain,
  Database,
  Crosshair,
  ChevronRight,
  FlaskConical,
  Layers,
  Clock,
  BookOpen,
  Download,
  Loader2,
  Upload,
  RefreshCw,
} from "lucide-react"
import { motion, AnimatePresence } from "framer-motion"
import SciTerm from "@/components/shared/SciTerm"
import WorkspaceModelPlayground from "@/components/target-intelligence/WorkspaceModelPlayground"
import InAppConfirmDialog from "@/components/target-intelligence/InAppConfirmDialog"
import { useKeyboardShortcuts } from "@/hooks/useKeyboardShortcuts"
import { cn } from "@/lib/utils"

declare global {
  interface Window {
    SmilesDrawer: any
    THREE: any
    XLSX: any
  }
}

const EASE_OUT_QUART: [number, number, number, number] = [0.25, 1, 0.5, 1]

const stagger = {
  hidden: {},
  show: { transition: { staggerChildren: 0.08 } },
}

const fadeUp = {
  hidden: { opacity: 0, y: 16 },
  show: { opacity: 1, y: 0, transition: { duration: 0.5, ease: EASE_OUT_QUART } },
}

const TAB_ITEMS = [
  { id: "single-tab", label: "Single Compound", icon: FlaskConical },
  { id: "batch-tab", label: "Batch Prediction", icon: Layers },
  { id: "history-tab", label: "History", icon: Clock },
  { id: "how-to-use-tab", label: "How to Use", icon: BookOpen },
]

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

export default function ModelPlaygroundPage() {
  const trustedModelUploadsEnabled = process.env.NEXT_PUBLIC_ALLOW_TRUSTED_MODEL_UPLOAD === "true"
  const [isPklModalOpen, setIsPklModalOpen] = useState(false)
  const [pklFile, setPklFile] = useState<File | null>(null)
  const [pklError, setPklError] = useState("")
  const [isLoading, setIsLoading] = useState(false)
  const [isBatchLoading, setIsBatchLoading] = useState(false)
  const [activeTab, setActiveTab] = useState("single-tab")
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [isModelLoaded, setIsModelLoaded] = useState(false)
  const [smilesInput, setSmilesInput] = useState("")
  const [selectedProtein, setSelectedProtein] = useState("")
  const [predictionResult, setPredictionResult] = useState<any>(null)
  const [batchSmiles, setBatchSmiles] = useState("")
  const [batchResults, setBatchResults] = useState<any[]>([])
  const [showBatchDetails, setShowBatchDetails] = useState(false)
  const [batchFilter, setBatchFilter] = useState("all")
  const [batchSort, setBatchSort] = useState("default")
  const [history, setHistory] = useState<any[]>([])
  const [singleResults, setSingleResults] = useState<any>(null)
  const [singleProteinOptions, setSingleProteinOptions] = useState<string[]>([])
  const [selectedSingleProtein, setSelectedSingleProtein] = useState("")
  const [batchProteinOptions, setBatchProteinOptions] = useState<string[]>([])
  const [selectedBatchProtein, setSelectedBatchProtein] = useState("")
  const [clearHistoryOpen, setClearHistoryOpen] = useState(false)

  useKeyboardShortcuts([
    { key: "Enter", ctrl: true, handler: () => predictSingle(), ignoreInputs: false },
    { key: "/", handler: () => document.getElementById("smiles-input")?.focus() },
  ])

  useEffect(() => {
    if (!trustedModelUploadsEnabled) return

    if (sessionStorage.getItem("pklLoaded") === "true") {
      setIsModelLoaded(true)
    } else {
      setIsPklModalOpen(true)
    }

    const initScripts = async () => {
      try {
        await loadScript("https://unpkg.com/smiles-drawer@2.0.1/dist/smiles-drawer.min.js")
        await loadScript("https://unpkg.com/three@0.155.0/build/three.min.js")
        await loadScript("https://unpkg.com/xlsx@0.18.5/dist/xlsx.full.min.js")

        if (sessionStorage.getItem("pklLoaded") === "true") {
          drawSmiles("", "smiles-canvas")
        }
      } catch (error) {
        console.error("Error loading scripts:", error)
      }
    }

    initScripts()
    loadHistory()
  }, [trustedModelUploadsEnabled])

  const loadScript = (src: string): Promise<void> => {
    return new Promise((resolve, reject) => {
      if (document.querySelector(`script[src="${src}"]`)) {
        resolve()
        return
      }

      const script = document.createElement("script")
      script.src = src
      script.onload = () => resolve()
      script.onerror = () => reject(new Error(`Failed to load script: ${src}`))
      document.head.appendChild(script)
    })
  }

  const drawSmiles = (smiles: string, canvasId = "smiles-canvas", isMini = false) => {
    if (!window.SmilesDrawer) return

    const canvas = document.getElementById(canvasId) as HTMLCanvasElement
    if (!canvas) return

    const container = canvas.parentElement
    if (!container) return

    const size = isMini ? container.clientWidth : Math.min(container.clientWidth, container.clientHeight) * 0.9
    canvas.width = size
    canvas.height = isMini ? 128 : size

    const drawer = new window.SmilesDrawer.Drawer({
      width: canvas.width,
      height: canvas.height,
      padding: isMini ? 10 : 20,
    })

    if (smiles.trim()) {
      window.SmilesDrawer.parse(
        smiles,
        (tree: any) => drawer.draw(tree, canvasId, "dark", false),
        () => {
          const ctx = canvas.getContext("2d")
          if (ctx) {
            ctx.clearRect(0, 0, canvas.width, canvas.height)
            ctx.font = "14px monospace"
            ctx.fillStyle = "rgba(255, 255, 255, 0.5)"
            ctx.textAlign = "center"
            ctx.fillText("Invalid SMILES", canvas.width / 2, canvas.height / 2)
          }
        },
      )
    } else {
      const ctx = canvas.getContext("2d")
      if (ctx) {
        ctx.clearRect(0, 0, canvas.width, canvas.height)
        ctx.font = "14px monospace"
        ctx.fillStyle = "rgba(255, 255, 255, 0.5)"
        ctx.textAlign = "center"
        ctx.fillText("Enter a SMILES string", canvas.width / 2, canvas.height / 2)
      }
    }
  }

  const performPrediction = async (smilesList: string[], targetProtein: string | null = null) => {
    if (!pklFile) {
      toast.error("Model file is required. Upload a .pkl file, then retry prediction.")
      return null
    }

    const formData = new FormData()
    formData.append("model", pklFile)
    formData.append("smiles_list", JSON.stringify(smilesList))
    if (targetProtein) {
      formData.append("target_protein", targetProtein)
    }

    try {
      const response = await fetch("/api/model-playground/predict", {
        method: "POST",
        body: formData,
      })
      const data = await response.json()
      if (!response.ok) {
        if (data.error === "protein_selection_required") {
          return { requiresProteinSelection: true, proteinOptions: data.protein_options }
        }
        if (data.code === "untrusted_model_upload_disabled") {
          toast.error("Custom pickle uploads are disabled on this deployment for security.")
          return null
        }
        toast.error(`Prediction failed: ${data.error || "No server detail was returned"}`)
        return null
      }
      return data
    } catch (error) {
      console.error("Prediction error:", error)
      toast.error("Prediction request failed. Check your network and model load status.")
      return null
    }
  }

  const loadModel = async () => {
    if (!pklFile) {
      setPklError("Model file is required. Upload a .pkl file first.")
      return
    }

    setIsLoading(true)
    setPklError("")

    try {
      const formData = new FormData()
      formData.append("model", pklFile)

      const response = await fetch("/api/model-playground/load-model", {
        method: "POST",
        body: formData,
      })

      if (response.ok) {
        setIsModelLoaded(true)
        setIsPklModalOpen(false)
        sessionStorage.setItem("pklLoaded", "true")
        setTimeout(() => drawSmiles("", "smiles-canvas"), 100)
      } else {
        const data = await response.json().catch(() => null)
        setPklError(
          data?.code === "untrusted_model_upload_disabled"
            ? "Custom pickle uploads are disabled on this deployment for security. Use the built-in QSARify prediction workflow instead."
            : "Model load failed. Confirm the .pkl file matches this predictor.",
        )
      }
    } catch (error) {
      console.error("Error loading model:", error)
      setPklError("Model load failed. Check your network, then retry.")
    } finally {
      setIsLoading(false)
    }
  }

  const predictSingle = async () => {
    const smiles = smilesInput.trim()
    if (!smiles) {
      toast.warning("Please enter a SMILES string.")
      return
    }

    setIsLoading(true)
    setSingleResults(null)

    const result = await performPrediction([smiles], selectedSingleProtein || null)

    if (result && result.requiresProteinSelection) {
      setSingleProteinOptions(result.proteinOptions)
      setIsLoading(false)
      return
    }

    if (result && result.length > 0) {
      setSingleResults(result[0])
      addToHistory({ type: "single", smiles, result: result[0], timestamp: new Date().toISOString() })
    }
    setIsLoading(false)
  }

  const predictBatch = async () => {
    const smilesList = batchSmiles
      .split("\n")
      .map((s) => s.trim())
      .filter((s) => s.length > 0)

    if (smilesList.length === 0) {
      toast.warning("Please enter SMILES strings for batch prediction.")
      return
    }

    setIsBatchLoading(true)
    setBatchResults([])

    const results = await performPrediction(smilesList, selectedBatchProtein || null)

    if (results && results.requiresProteinSelection) {
      setBatchProteinOptions(results.proteinOptions)
      setIsBatchLoading(false)
      return
    }

    if (results) {
      setBatchResults(results)
      addToHistory({ type: "batch", smiles: smilesList, results, timestamp: new Date().toISOString() })
    }
    setIsBatchLoading(false)
  }

  const openTab = (tabName: string) => {
    setActiveTab(tabName)
    if (tabName === "history-tab") {
      loadHistory()
    }
  }

  const setExample = (smiles: string) => {
    setSmilesInput(smiles)
    drawSmiles(smiles)
  }

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) {
      toast.warning("Please select a file.")
      return
    }

    const reader = new FileReader()

    reader.onload = (e) => {
      try {
        if (file.name.toLowerCase().endsWith(".txt")) {
          setBatchSmiles(e.target?.result as string)
        } else if (/\.(xlsx|xls)$/i.test(file.name)) {
          const data = new Uint8Array(e.target?.result as ArrayBuffer)
          const workbook = window.XLSX.read(data, { type: "array" })
          const sheetName = workbook.SheetNames[0]
          const worksheet = workbook.Sheets[sheetName]
          setBatchSmiles(
            window.XLSX.utils
              .sheet_to_json(worksheet, { header: 1 })
              .flat()
              .join("\n")
          )
        } else {
          toast.error("Unsupported file format. Please use .txt, .xlsx, or .xls files.")
        }
      } catch (err) {
        console.error("Error reading file:", err)
        toast.error("Error reading file. Please check the file format.")
      }
    }

    if (/\.(xlsx|xls)$/i.test(file.name)) {
      reader.readAsArrayBuffer(file)
    } else {
      reader.readAsText(file)
    }
  }

  const handlePklUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    setPklError("")

    if (file && file.name.toLowerCase().endsWith(".pkl")) {
      setPklFile(file)
    } else {
      setPklFile(null)
      if (file) {
        setPklError("Invalid file type. Select a .pkl model file to continue.")
      }
    }
  }

  const exportBatchResults = () => {
    if (batchResults.length === 0) {
      toast.info("No results to export.")
      return
    }

    const data = batchResults.map((item) => ({
      SMILES: item.smiles,
      Prediction: item.error ? "Error" : item.prediction,
      Confidence: item.error ? "N/A" : (item.confidence * 100).toFixed(1) + "%",
      Error: item.error || "None",
    }))

    const worksheet = window.XLSX.utils.json_to_sheet(data)
    const workbook = window.XLSX.utils.book_new()
    window.XLSX.utils.book_append_sheet(workbook, worksheet, "Batch Results")

    const timestamp = new Date().toISOString().slice(0, 19).replace(/:/g, "-")
    window.XLSX.writeFile(workbook, `batch_prediction_results_${timestamp}.xlsx`)
  }

  const addToHistory = (item: any) => {
    const currentHistory = JSON.parse(localStorage.getItem("playgroundHistory") || "[]")
    currentHistory.unshift(item)
    if (currentHistory.length > 50) currentHistory.pop()
    localStorage.setItem("playgroundHistory", JSON.stringify(currentHistory))
    setHistory(currentHistory)
  }

  const loadHistory = () => {
    const savedHistory = JSON.parse(localStorage.getItem("playgroundHistory") || "[]")
    setHistory(savedHistory)
  }

  const clearHistory = () => {
    setClearHistoryOpen(true)
  }

  const confirmClearHistory = () => {
    localStorage.removeItem("playgroundHistory")
    setHistory([])
    setClearHistoryOpen(false)
  }

  if (!trustedModelUploadsEnabled) {
    return (
      <motion.div
        initial="hidden"
        animate="show"
        variants={stagger}
        className="min-h-screen text-stone-100 px-4 py-12 sm:px-6 lg:px-8"
      >
        <div className="mx-auto w-full max-w-5xl space-y-6">
          <WorkflowBreadcrumb currentStep={3} />
          <WorkspaceModelPlayground />
          <motion.div variants={fadeUp} className="bg-stone-950/60 border border-stone-800/50 rounded-2xl p-8 sm:p-12 text-center">
            <Brain className="w-12 h-12 mx-auto mb-5 text-rose-400" />
            <h1 className="text-3xl font-bold text-stone-100 mb-4">Trusted Model Playground</h1>
            <p className="text-stone-400 leading-relaxed max-w-xl mx-auto mb-8">
              Custom pickle/joblib model loading is disabled on this deployment for security. Use the built-in QSARify
              workflow for validated screening predictions, or enable trusted model testing only in an isolated deployment.
            </p>
            <Link
              href="/login?redirect=/ADPredictModel"
              className="inline-flex items-center gap-2 bg-rose-600 hover:bg-rose-500 text-white font-semibold py-3 px-6 rounded-xl transition-colors"
            >
              Open AD Predict
              <ChevronRight className="w-4 h-4" />
            </Link>
          </motion.div>
        </div>
      </motion.div>
    )
  }

  return (
    <>
    <motion.div
      variants={stagger}
      initial="hidden"
      animate="show"
      className="min-h-screen text-stone-100"
    >
      {/* ── PKL Upload Modal ── */}
      <AnimatePresence>
        {isPklModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.3, ease: EASE_OUT_QUART }}
              className="bg-stone-950 border border-stone-800/50 rounded-2xl w-full max-w-lg p-8 text-center shadow-2xl"
            >
              <div className="w-14 h-14 rounded-2xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-center mx-auto mb-5">
                <Upload className="w-7 h-7 text-rose-400" />
              </div>
              <h2 className="text-2xl font-bold text-stone-100 mb-3">Model File Required</h2>
              <p className="text-stone-400 mb-6 text-sm">
                Upload the pre-trained machine learning model file (<code className="text-rose-400">.pkl</code>) generated from the QSARify pipeline to activate predictions.
              </p>

              <label
                htmlFor="pkl-file-input"
                className={cn(
                  "w-full flex flex-col items-center justify-center bg-stone-900/50 border-2 border-dashed rounded-xl p-8 cursor-pointer transition-colors",
                  pklFile ? "border-emerald-500/50 bg-emerald-500/5" : "border-stone-700 hover:border-rose-500/50 hover:bg-stone-900/70"
                )}
              >
                <Upload className={cn("w-10 h-10 mb-3", pklFile ? "text-emerald-400" : "text-stone-600")} />
                <span className={cn("font-medium text-sm", pklFile ? "text-emerald-400" : "text-stone-400")}>
                  {pklFile ? pklFile.name : "Click to upload or drag & drop"}
                </span>
                <span className="mt-1 text-xs text-stone-600">A file with the .pkl extension is required</span>
              </label>
              <input type="file" id="pkl-file-input" className="hidden" accept=".pkl" onChange={handlePklUpload} />

              {pklError && <p className="text-red-400 text-sm mt-3">{pklError}</p>}

              <button
                onClick={loadModel}
                disabled={!pklFile || isLoading}
                className="mt-6 w-full bg-rose-600 hover:bg-rose-500 disabled:opacity-40 disabled:cursor-not-allowed text-white font-semibold py-3 px-4 rounded-xl flex items-center justify-center transition-colors"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Loading Model…
                  </>
                ) : (
                  "Load Model & Begin"
                )}
              </button>
              <p className="text-xs text-stone-600 mt-3">This is a one-time action for your current session.</p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="relative z-10 w-full min-h-screen p-4 sm:p-6 lg:p-8 flex flex-col items-center pt-24">
        <div className="w-full max-w-4xl">

          {/* ── Header ── */}
          <motion.header variants={fadeUp} className="mb-10">
            <div className="flex items-center gap-2 mb-4">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs font-medium tracking-wide">
                <Crosshair className="w-3 h-3" />
                Custom Model
              </span>
            </div>
            <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold tracking-tight text-stone-50 mb-3">
              <Brain className="inline-block w-8 h-8 mr-2 text-rose-500" />
              QSAR Model Playground
            </h1>
            <p className="text-base sm:text-lg text-stone-400 max-w-2xl">
              Test a trusted custom QSAR model in an explicitly enabled isolated deployment. Public deployments keep arbitrary
              <code className="text-rose-400">.pkl</code> loading disabled and should use AD Predict.
            </p>
          </motion.header>

          <motion.div variants={fadeUp}>
            <WorkflowBreadcrumb currentStep={3} />
          </motion.div>

          <WorkspaceModelPlayground />

          {/* ── Upload model banner ── */}
          {!isModelLoaded && !isPklModalOpen && (
            <motion.div
              variants={fadeUp}
              className="bg-stone-950/60 backdrop-blur-xl border border-rose-500/20 rounded-2xl p-5 mb-6 flex flex-col sm:flex-row items-center justify-between gap-4"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-rose-500/10 flex items-center justify-center flex-shrink-0">
                  <Upload className="w-5 h-5 text-rose-400" />
                </div>
                <div>
                  <h3 className="font-semibold text-stone-100">Trusted model testing</h3>
                  <p className="text-sm text-stone-500">This deployment explicitly permits trusted model loading.</p>
                </div>
              </div>
              <button
                onClick={() => setIsPklModalOpen(true)}
                className="shrink-0 bg-rose-600 hover:bg-rose-500 text-white font-semibold py-2.5 px-6 rounded-xl transition-colors"
              >
                Upload Model
              </button>
            </motion.div>
          )}

          {/* ── Main card ── */}
          <motion.div
            variants={fadeUp}
            className="bg-stone-950/60 backdrop-blur-xl border border-stone-800/50 rounded-2xl shadow-2xl p-4 sm:p-6 lg:p-8"
          >
            {/* Tab navigation */}
            <div className="mb-8 flex items-center justify-between border-b border-stone-800/50">
              <nav className="-mb-px flex space-x-1 sm:space-x-2 overflow-x-auto" role="tablist" aria-label="Prediction tabs">
                {TAB_ITEMS.map((tab) => {
                  const Icon = tab.icon
                  const isActive = activeTab === tab.id
                  return (
                    <button
                      key={tab.id}
                      role="tab"
                      aria-selected={isActive}
                      aria-controls={`panel-${tab.id}`}
                      className={cn(
                        "whitespace-nowrap py-3 px-3 sm:px-4 border-b-2 font-medium text-sm transition-colors flex items-center gap-2",
                        isActive
                          ? "border-rose-500 text-rose-400"
                          : "border-transparent text-stone-500 hover:text-stone-300 hover:border-stone-600"
                      )}
                      onClick={() => openTab(tab.id)}
                    >
                      <Icon className="w-4 h-4" />
                      <span className="hidden sm:inline">{tab.label}</span>
                    </button>
                  )
                })}
              </nav>
              <button
                onClick={() => setIsPklModalOpen(true)}
                className="ml-4 px-3 py-2 rounded-lg bg-stone-800/50 hover:bg-stone-700/50 border border-stone-700/50 text-stone-300 font-medium text-sm flex items-center gap-2 transition-colors whitespace-nowrap"
                aria-label="Change model file"
              >
                <RefreshCw className="w-4 h-4" />
                <span className="hidden sm:inline">Change Model</span>
              </button>
            </div>

            {/* ────── Tab panels ────── */}
            <AnimatePresence mode="wait">

              {/* ── Single Compound Tab ── */}
              {activeTab === "single-tab" && (
                <motion.div
                  key="single"
                  variants={fadeUp}
                  initial="hidden"
                  animate="show"
                  exit="hidden"
                  id="panel-single-tab"
                  role="tabpanel"
                >
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                    <div>
                      <label htmlFor="smiles-input" className="block text-sm font-medium text-stone-300 mb-2">
                        <SciTerm term="SMILES">SMILES</SciTerm> String
                      </label>
                      <input
                        type="text"
                        id="smiles-input"
                        value={smilesInput}
                        onChange={(e) => {
                          setSmilesInput(e.target.value)
                          drawSmiles(e.target.value)
                        }}
                        className="w-full bg-stone-900/50 border border-stone-800 rounded-xl p-3 text-stone-100 placeholder:text-stone-600 focus:ring-2 focus:ring-rose-500/40 focus:border-rose-500/50 transition font-mono"
                        placeholder="e.g., CC(=O)OC1=CC=CC=C1C(=O)O"
                      />
                      <p className="text-xs text-stone-500 mt-1.5">
                        Example: CC(=O)Oc1ccccc1C(=O)O (Aspirin)
                      </p>

                      {singleProteinOptions.length > 0 && (
                        <div className="mt-6">
                          <label className="block text-sm font-medium text-stone-300 mb-2">Select Target Protein</label>
                          <select
                            value={selectedSingleProtein}
                            onChange={(e) => setSelectedSingleProtein(e.target.value)}
                            className="w-full bg-stone-900/50 border border-stone-800 rounded-xl p-3 text-stone-100 focus:ring-2 focus:ring-rose-500/40 focus:border-rose-500/50 transition"
                          >
                            {singleProteinOptions.map((option) => (
                              <option key={option} value={option}>
                                {option}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      <button
                        onClick={predictSingle}
                        disabled={isLoading}
                        className="mt-8 w-full bg-rose-600 hover:bg-rose-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold py-3 px-4 rounded-xl flex items-center justify-center transition-colors"
                      >
                        {isLoading ? (
                          <>
                            <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                            Predicting…
                          </>
                        ) : (
                          "Predict Activity"
                        )}
                      </button>
                      <p className="mt-2 text-center">
                        <kbd className="text-xs text-stone-600 px-1.5 py-0.5 border border-stone-800 rounded bg-stone-900/50">Ctrl+Enter</kbd>
                      </p>
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-stone-300 mb-2">2D Structure</label>
                      <div className="bg-stone-900/30 border border-stone-800/50 rounded-xl h-60 flex items-center justify-center p-2">
                        <canvas id="smiles-canvas"></canvas>
                      </div>
                    </div>
                  </div>

                  {/* Example compounds */}
                  <div className="mt-8">
                    <h3 className="text-sm font-medium text-stone-400 mb-3">Example Compounds</h3>
                    <div className="flex flex-wrap gap-2">
                      {[
                        { name: "Aspirin", smiles: "CC(=O)OC1=CC=CC=C1C(=O)O" },
                        { name: "Ibuprofen", smiles: "CC(C)CC1=CC=C(C=C1)C(C)C(=O)O" },
                        { name: "Caffeine", smiles: "CN1C=NC2=C1C(=O)N(C(=O)N2C)C" },
                        { name: "Salicylic Acid", smiles: "C1=CC=C(C(=C1)C(=O)O)O" },
                      ].map((ex) => (
                        <button
                          key={ex.name}
                          onClick={() => setExample(ex.smiles)}
                          className="text-xs bg-stone-800/50 hover:bg-stone-700/50 text-stone-300 border border-stone-700/50 font-medium py-1.5 px-3 rounded-full transition-colors"
                        >
                          {ex.name}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Single results */}
                  {singleResults && (
                    <motion.div
                      variants={fadeUp}
                      initial="hidden"
                      animate="show"
                      className="mt-8"
                      aria-live="polite"
                    >
                      <div
                        className={cn(
                          "p-5 rounded-xl border",
                          singleResults.error
                            ? "bg-amber-500/10 border-amber-500/30"
                            : singleResults.prediction === "Active"
                            ? "bg-emerald-500/10 border-emerald-500/30"
                            : "bg-red-500/10 border-red-500/30"
                        )}
                      >
                        {singleResults.error ? (
                          <div>
                            <h3 className="font-bold text-amber-300">Prediction Error</h3>
                            <p className="text-stone-300">{singleResults.error}</p>
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-center">
                            <div>
                              <p className="text-xs text-stone-500 mb-1">Prediction</p>
                              <p className={cn("text-2xl font-bold", singleResults.prediction === "Active" ? "text-emerald-400" : "text-red-400")}>
                                {singleResults.prediction}
                              </p>
                            </div>
                            <div>
                              <p className="text-xs text-stone-500 mb-1">Confidence</p>
                              <p className="text-2xl font-bold text-stone-200">
                                {(singleResults.confidence * 100).toFixed(1)}%
                              </p>
                            </div>
                          </div>
                        )}
                      </div>
                    </motion.div>
                  )}

                  {singleResults && (
                    <div className="mt-6 flex flex-wrap items-center gap-3 rounded-xl border border-stone-800/50 bg-stone-900/30 p-4">
                      <p className="text-sm text-stone-500">Done predicting?</p>
                      <Link href="/dashboard" className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-rose-500 transition-colors">
                        View Dashboard
                      </Link>
                      <Link href="/DataCollection" className="inline-flex items-center gap-1.5 rounded-lg border border-stone-700/50 px-3 py-1.5 text-sm font-medium text-stone-300 hover:bg-stone-800/50 transition-colors">
                        Collect More Data
                      </Link>
                    </div>
                  )}
                </motion.div>
              )}

              {/* ── Batch Prediction Tab ── */}
              {activeTab === "batch-tab" && (
                <motion.div
                  key="batch"
                  variants={fadeUp}
                  initial="hidden"
                  animate="show"
                  exit="hidden"
                  id="panel-batch-tab"
                  role="tabpanel"
                >
                  <div>
                    <label className="block text-sm font-medium text-stone-300 mb-2">
                      <SciTerm term="SMILES">SMILES</SciTerm> Strings (one per line)
                    </label>
                    <textarea
                      value={batchSmiles}
                      onChange={(e) => setBatchSmiles(e.target.value)}
                      className="w-full h-40 bg-stone-900/50 border border-stone-800 rounded-xl p-3 text-stone-100 placeholder:text-stone-600 focus:ring-2 focus:ring-rose-500/40 focus:border-rose-500/50 transition font-mono text-sm"
                      placeholder="CC(=O)OC1=CC=CC=C1C(=O)O&#10;CC(C)CC1=CC=C(C=C1)C(C)C(=O)O&#10;CN1C=NC2=C1C(=O)N(C(=O)N2C)C"
                    />
                  </div>

                  <div className="mt-6">
                    <label className="block text-sm font-medium text-stone-300 mb-2">
                      Or upload a file (.txt, .xlsx, .xls)
                    </label>
                    <input
                      type="file"
                      accept=".txt,.xlsx,.xls"
                      onChange={handleFileUpload}
                      className="w-full bg-stone-900/50 border border-stone-800 rounded-xl p-3 text-white transition file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-medium file:bg-rose-600 file:text-white hover:file:bg-rose-500"
                    />
                  </div>

                  {batchProteinOptions.length > 0 && (
                    <div className="mt-6">
                      <label className="block text-sm font-medium text-stone-300 mb-2">Select Target Protein</label>
                      <select
                        value={selectedBatchProtein}
                        onChange={(e) => setSelectedBatchProtein(e.target.value)}
                        className="w-full bg-stone-900/50 border border-stone-800 rounded-xl p-3 text-stone-100 focus:ring-2 focus:ring-rose-500/40 focus:border-rose-500/50 transition"
                      >
                        {batchProteinOptions.map((option) => (
                          <option key={option} value={option}>
                            {option}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <button
                    onClick={predictBatch}
                    disabled={isBatchLoading}
                    className="mt-8 w-full bg-rose-600 hover:bg-rose-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold py-3 px-4 rounded-xl flex items-center justify-center transition-colors"
                  >
                    {isBatchLoading ? (
                      <>
                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                        Predicting…
                      </>
                    ) : (
                      "Run Batch Prediction"
                    )}
                  </button>

                  {/* Batch results */}
                  {batchResults.length > 0 && (
                    <motion.div variants={fadeUp} initial="hidden" animate="show" className="mt-8">
                      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-6 gap-4">
                        <h3 className="text-xl font-bold text-stone-100">Batch Results</h3>
                        <button
                          onClick={exportBatchResults}
                          className="w-full sm:w-auto bg-stone-800/50 hover:bg-stone-700/50 text-stone-300 border border-stone-700/50 font-medium text-sm py-2 px-4 rounded-lg transition-colors flex items-center gap-2"
                        >
                          <Download className="w-4 h-4" />
                          Export Results
                        </button>
                      </div>

                      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                        <div className="bg-stone-900/50 border border-stone-800/50 p-3 rounded-xl text-center">
                          <div className="text-2xl font-bold text-stone-100">{batchResults.length}</div>
                          <div className="text-xs text-stone-500">Total</div>
                        </div>
                        <div className="bg-stone-900/50 border border-stone-800/50 p-3 rounded-xl text-center">
                          <div className="text-2xl font-bold text-emerald-400">
                            {batchResults.filter((r) => !r.error && r.prediction === "Active").length}
                          </div>
                          <div className="text-xs text-stone-500">Active</div>
                        </div>
                        <div className="bg-stone-900/50 border border-stone-800/50 p-3 rounded-xl text-center">
                          <div className="text-2xl font-bold text-red-400">
                            {batchResults.filter((r) => !r.error && r.prediction === "Inactive").length}
                          </div>
                          <div className="text-xs text-stone-500">Inactive</div>
                        </div>
                        <div className="bg-stone-900/50 border border-stone-800/50 p-3 rounded-xl text-center">
                          <div className="text-2xl font-bold text-amber-400">
                            {batchResults.filter((r) => !!r.error).length}
                          </div>
                          <div className="text-xs text-stone-500">Errors</div>
                        </div>
                      </div>

                      <button
                        onClick={() => setShowBatchDetails(!showBatchDetails)}
                        className="mt-4 w-full bg-stone-800/50 hover:bg-stone-700/50 text-stone-300 border border-stone-700/50 font-semibold py-2 px-4 rounded-xl flex items-center justify-center transition-colors"
                      >
                        {showBatchDetails ? "Hide Detailed Results" : "Show Detailed Results"}
                      </button>

                      {showBatchDetails && (
                        <div className="mt-6">
                          <div className="flex flex-wrap gap-4 mb-4">
                            <div className="flex items-center gap-2">
                              <label className="text-sm text-stone-400">Filter:</label>
                              {["all", "active", "inactive", "error"].map((filter) => (
                                <button
                                  key={filter}
                                  onClick={() => setBatchFilter(filter)}
                                  className={cn(
                                    "px-3 py-1.5 rounded-lg text-sm transition-colors",
                                    batchFilter === filter
                                      ? "bg-rose-600 text-white"
                                      : "bg-stone-800/50 text-stone-400 hover:text-stone-200 border border-stone-700/50"
                                  )}
                                >
                                  {filter.charAt(0).toUpperCase() + filter.slice(1)}
                                </button>
                              ))}
                            </div>
                            <div className="flex items-center gap-2">
                              <label className="text-sm text-stone-400">Sort:</label>
                              <select
                                value={batchSort}
                                onChange={(e) => setBatchSort(e.target.value)}
                                className="bg-stone-900/50 text-stone-300 rounded-lg p-2 text-sm border border-stone-800"
                              >
                                <option value="default">Default</option>
                                <option value="confidence-desc">Confidence (High→Low)</option>
                                <option value="confidence-asc">Confidence (Low→High)</option>
                              </select>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                            {batchResults
                              .filter((item) => {
                                if (batchFilter === "all") return true
                                if (batchFilter === "active") return !item.error && item.prediction === "Active"
                                if (batchFilter === "inactive") return !item.error && item.prediction === "Inactive"
                                if (batchFilter === "error") return !!item.error
                                return true
                              })
                              .sort((a, b) => {
                                if (batchSort === "confidence-desc") return (b.confidence || 0) - (a.confidence || 0)
                                if (batchSort === "confidence-asc") return (a.confidence || 0) - (b.confidence || 0)
                                return 0
                              })
                              .map((item, index) => {
                                if (item.error) {
                                  return (
                                    <div key={index} className="bg-amber-500/10 border border-amber-500/30 p-3 rounded-xl">
                                      <p className="font-mono text-sm break-all text-stone-300">{item.smiles}</p>
                                      <p className="font-bold text-amber-300 text-sm mt-1">Error: {item.error}</p>
                                    </div>
                                  )
                                }
                                const isActive = item.prediction === "Active"
                                return (
                                  <div
                                    key={index}
                                    className={cn(
                                      "bg-stone-900/30 p-3 rounded-xl border",
                                      isActive ? "border-emerald-500/40" : "border-rose-500/40"
                                    )}
                                  >
                                    <p className="font-mono text-sm break-all text-stone-300">{item.smiles}</p>
                                    <p className="mt-2">
                                      <span className="text-stone-500 text-sm">Prediction: </span>
                                      <strong className={isActive ? "text-emerald-400" : "text-red-400"}>
                                        {item.prediction}
                                      </strong>
                                    </p>
                                    <p className="text-sm text-stone-500">
                                      Confidence: {(item.confidence * 100).toFixed(1)}%
                                    </p>
                                  </div>
                                )
                              })}
                          </div>
                        </div>
                      )}
                    </motion.div>
                  )}

                  {batchResults.length > 0 && (
                    <div className="mt-6 flex flex-wrap items-center gap-3 rounded-xl border border-stone-800/50 bg-stone-900/30 p-4">
                      <p className="text-sm text-stone-500">Done predicting?</p>
                      <Link href="/dashboard" className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-rose-500 transition-colors">
                        View Dashboard
                      </Link>
                      <Link href="/DataCollection" className="inline-flex items-center gap-1.5 rounded-lg border border-stone-700/50 px-3 py-1.5 text-sm font-medium text-stone-300 hover:bg-stone-800/50 transition-colors">
                        Collect More Data
                      </Link>
                    </div>
                  )}
                </motion.div>
              )}

              {/* ── History Tab ── */}
              {activeTab === "history-tab" && (
                <motion.div
                  key="history"
                  variants={fadeUp}
                  initial="hidden"
                  animate="show"
                  exit="hidden"
                  id="panel-history-tab"
                  role="tabpanel"
                >
                  <div className="flex justify-between items-center mb-6">
                    <h2 className="text-xl font-bold text-stone-100">Prediction History</h2>
                    <button
                      onClick={clearHistory}
                      className="bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-red-400 font-medium py-2 px-4 rounded-lg flex items-center text-sm transition-colors"
                    >
                      Clear History
                    </button>
                  </div>
                  <div className="space-y-3">
                    {history.length === 0 ? (
                      <div className="text-center py-12">
                        <Clock className="w-10 h-10 text-stone-700 mx-auto mb-3" />
                        <p className="text-stone-500">Your prediction history will appear here.</p>
                      </div>
                    ) : (
                      history.map((item, index) => (
                        <div
                          key={index}
                          className="bg-stone-900/30 border border-stone-800/50 p-4 rounded-xl flex justify-between items-center hover:bg-stone-800/30 transition-colors"
                        >
                          <div>
                            <p className="font-medium text-stone-200 break-all">
                              {item.type === "single" ? item.smiles : `${item.smiles?.length || item.results?.length || 0} Compounds`}
                            </p>
                            <span className="text-xs text-stone-600">
                              {item.type === "single" ? "Single Prediction" : "Batch Prediction"}
                            </span>
                          </div>
                          <p className="text-sm text-stone-600 whitespace-nowrap ml-4">{new Date(item.timestamp).toLocaleString()}</p>
                        </div>
                      ))
                    )}
                  </div>
                </motion.div>
              )}

              {/* ── How to Use Tab ── */}
              {activeTab === "how-to-use-tab" && (
                <motion.div
                  key="how-to-use"
                  variants={fadeUp}
                  initial="hidden"
                  animate="show"
                  exit="hidden"
                  id="panel-how-to-use-tab"
                  role="tabpanel"
                >
                  <h2 className="text-xl font-bold text-stone-100 mb-4">How to Use This Tool</h2>
                  <div className="text-stone-300 leading-relaxed space-y-4">
                    <p>
                      This application serves as a playground for testing QSAR (Quantitative Structure-Activity
                      Relationship) models that you have built using the QSARify pipeline, particularly the{" "}
                      <strong className="text-stone-100">Model Bench</strong> tool.
                    </p>
                    <ol className="list-decimal list-inside space-y-3 pl-2">
                      <li>
                        <strong className="text-stone-100">Train Your Model:</strong> Use the{" "}
                        <Link href="/ModelBench" className="text-rose-400 hover:underline">
                          Model Bench
                        </Link>{" "}
                        to train a classification model on your own dataset. Upon completion, it will produce a{" "}
                        <code className="text-rose-400">.pkl</code> file.
                      </li>
                      <li>
                        <strong className="text-stone-100">Upload Your Model:</strong> When you first open this page, you
                        will be prompted to upload that <code className="text-rose-400">.pkl</code> file.
                      </li>
                      <li>
                        <strong className="text-stone-100">Handle Categorical Models:</strong> If your model was trained
                        on data with multiple categories, the application will detect this and show a dropdown menu.
                      </li>
                      <li>
                        <strong className="text-stone-100">Make Predictions:</strong>
                        <ul className="list-disc list-inside pl-6 mt-2 space-y-1">
                          <li>
                            Use the &quot;Single Compound&quot; tab to test one chemical at a time by providing its{" "}
                            <SciTerm term="SMILES">SMILES</SciTerm> string.
                          </li>
                          <li>
                            Use the &quot;Batch Prediction&quot; tab to test multiple compounds by entering a list of{" "}
                            <SciTerm term="SMILES">SMILES</SciTerm> or uploading a file.
                          </li>
                        </ul>
                      </li>
                      <li>
                        <strong className="text-stone-100">Analyze Results:</strong> The application will predict whether
                        each compound is &quot;Active&quot; or &quot;Inactive&quot; and provide a confidence score.
                      </li>
                    </ol>
                  </div>
                </motion.div>
              )}

            </AnimatePresence>
          </motion.div>
        </div>
      </div>
    </motion.div>
    <InAppConfirmDialog open={clearHistoryOpen} title="Clear prediction history?" description="This removes the browser-local history for this Playground. It does not delete saved reports, datasets, models, or deployments." confirmLabel="Clear history" destructive onCancel={() => setClearHistoryOpen(false)} onConfirm={confirmClearHistory} />
    </>
  )
}
