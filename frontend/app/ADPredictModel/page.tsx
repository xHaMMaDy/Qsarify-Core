"use client"

import type React from "react"
import { useEffect, useState, useRef } from "react"
import { toast } from "sonner"
import { computeErrorMessage, readComputeError } from "@/lib/compute-errors"
import Link from "next/link"
import {
  Brain,
  Database,
  Crosshair,
  ChevronRight,
  FlaskConical,
  Layers,
  Clock,
  Info,
  Download,
  Loader2,
} from "lucide-react"
import { motion, AnimatePresence } from "framer-motion"
import SciTerm from "@/components/shared/SciTerm"
import { LoadingSpinner } from "@/components/ui/loading-spinner"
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

interface PredictionResult {
  smiles: string
  target_protein: string
  prediction: string
  confidence: number
  error?: string
}

interface HistoryItem {
  type: "single" | "batch"
  timestamp: string
  smiles?: string
  target: string
  result?: PredictionResult
  results?: PredictionResult[]
}

function WorkflowBreadcrumb({ currentStep }: { currentStep: 1 | 2 | 3 }) {
  const steps = [
    { label: "Collect Data", href: "/DataCollection", icon: Database },
    { label: "Train Models", href: "/ModelBench", icon: Brain },
    { label: "Predict", href: "/ADPredictModel", icon: Crosshair },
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

const TAB_ITEMS = [
  { id: "single-tab", label: "Single Compound", icon: FlaskConical },
  { id: "batch-tab", label: "Batch Prediction", icon: Layers },
  { id: "history-tab", label: "History", icon: Clock },
  { id: "about-tab", label: "About", icon: Info },
]

export default function ADPredictModelPage() {
  const [smilesInput, setSmilesInput] = useState("")
  const [targetProtein, setTargetProtein] = useState("All Targets")
  const [batchSmiles, setBatchSmiles] = useState("")
  const [batchTargetProtein, setBatchTargetProtein] = useState("MAO-B")
  const [batchFile, setBatchFile] = useState<File | null>(null)
  const [activeTab, setActiveTab] = useState("single-tab")
  const [singleResults, setSingleResults] = useState<PredictionResult | PredictionResult[] | null>(null)
  const [batchResults, setBatchResults] = useState<PredictionResult[]>([])
  const [showBatchDetails, setShowBatchDetails] = useState(false)
  const [batchFilter, setBatchFilter] = useState("all")
  const [batchSort, setBatchSort] = useState("default")
  const [isLoading, setIsLoading] = useState(false)
  const [isBatchLoading, setIsBatchLoading] = useState(false)
  const [singleError, setSingleError] = useState("")
  const [batchError, setBatchError] = useState("")
  const [historyVersion, setHistoryVersion] = useState(0)

  const smilesCanvasRef = useRef<HTMLCanvasElement>(null)

  useKeyboardShortcuts([
    { key: "Enter", ctrl: true, handler: () => predictSingle(), ignoreInputs: false },
    { key: "/", handler: () => document.getElementById("smiles-input")?.focus() },
  ])

  // Initialize external libraries
  useEffect(() => {
    if (typeof window === "undefined") return

    const loadScript = (src: string): Promise<void> => {
      return new Promise((resolve, reject) => {
        const script = document.createElement("script")
        script.src = src
        script.onload = () => resolve()
        script.onerror = reject
        document.head.appendChild(script)
      })
    }

    const initializeApp = async () => {
      try {
        await loadScript("https://unpkg.com/smiles-drawer@2.0.1/dist/smiles-drawer.min.js")
        await loadScript("https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js")
        drawSmiles("", "smiles-canvas")
        loadHistory()
      } catch (error) {
        console.error("Failed to load external libraries:", error)
      }
    }

    initializeApp()
  }, [])

  const drawSmiles = (smiles: string, canvasId: string, isMini = false) => {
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

  const openTab = (tabName: string) => {
    setActiveTab(tabName)
    if (tabName === "history-tab") {
      loadHistory()
    }
  }

  const setExample = (smiles: string) => {
    setSmilesInput(smiles)
    drawSmiles(smiles, "smiles-canvas")
  }

  const predictSingle = async () => {
    if (isLoading) return
    if (!smilesInput.trim()) {
      setSingleError("Please enter a SMILES string.")
      return
    }

    setSingleError("")
    setIsLoading(true)
    setSingleResults(null)

    try {
      const response = await fetch("/api/predict", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ smiles: smilesInput, target_protein: targetProtein }),
      })

      if (!response.ok) throw new Error(await readComputeError(response))
      const data = await response.json()

      setSingleResults(data)
      addToHistory({
        type: "single",
        timestamp: new Date().toISOString(),
        result: data,
        smiles: smilesInput,
        target: targetProtein,
      })
    } catch (error) {
      setSingleError(computeErrorMessage(error, "Could not complete the prediction. Check your connection and try again."))
    } finally {
      setIsLoading(false)
    }
  }

  const predictBatch = async () => {
    const smilesList = batchSmiles
      .trim()
      .split("\n")
      .map((s) => s.trim())
      .filter((s) => s)
    if (smilesList.length === 0) {
      setBatchError("Please enter at least one SMILES string.")
      return
    }

    setBatchError("")
    setIsBatchLoading(true)
    setBatchResults([])

    try {
      const payload = smilesList.map((smiles) => ({ smiles, target_protein: batchTargetProtein }))
      const response = await fetch("/api/predict", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })

      if (!response.ok) throw new Error(await readComputeError(response))
      const results = await response.json()

      setBatchResults(results)
      addToHistory({
        type: "batch",
        timestamp: new Date().toISOString(),
        target: batchTargetProtein,
        results,
      })
    } catch (error) {
      setBatchError(computeErrorMessage(error, "Could not complete batch prediction. Check your connection and try again."))
    } finally {
      setIsBatchLoading(false)
    }
  }

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return

    setBatchFile(file)
    const reader = new FileReader()

    reader.onload = (e) => {
      try {
        if (file.name.toLowerCase().endsWith(".txt")) {
          setBatchSmiles(e.target?.result as string)
        } else if (/\.(xlsx|xls)$/i.test(file.name)) {
          const workbook = window.XLSX.read(new Uint8Array(e.target?.result as ArrayBuffer), { type: "array" })
          const json = window.XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]], { header: 1 })
          setBatchSmiles(
            json
              .map((row: any) => row[0])
              .filter(Boolean)
              .join("\n"),
          )
        } else {
          throw new Error("Unsupported file type.")
        }
      } catch (err) {
        toast.error("Error processing file: " + (err instanceof Error ? err.message : "Unknown error"))
      }
    }

    if (/\.(xlsx|xls)$/i.test(file.name)) {
      reader.readAsArrayBuffer(file)
    } else {
      reader.readAsText(file)
    }
  }

  const exportBatchResults = () => {
    if (batchResults.length === 0) {
      toast.info("No results to export.")
      return
    }

    const filteredData = getFilteredBatchResults()
    if (filteredData.length === 0) {
      toast.info("No results for the current filter to export.")
      return
    }

    const data = filteredData.map((item) => ({
      SMILES: item.smiles,
      "Target Protein": item.target_protein,
      Prediction: item.error ? "Error" : item.prediction,
      "Confidence (%)": item.error ? "" : (item.confidence * 100).toFixed(1),
      Error: item.error || "",
    }))

    const worksheet = window.XLSX.utils.json_to_sheet(data)
    const workbook = window.XLSX.utils.book_new()
    window.XLSX.utils.book_append_sheet(workbook, worksheet, "Prediction Results")

    const now = new Date()
    const timestamp = now.toISOString().replace(/:/g, "-").slice(0, 19)
    const fileName = `${batchTargetProtein}-${batchFilter.charAt(0).toUpperCase() + batchFilter.slice(1)}-${timestamp}_Qsarify.com.xlsx`

    window.XLSX.writeFile(workbook, fileName)
  }

  const getFilteredBatchResults = () => {
    return batchResults.filter((item) => {
      if (batchFilter === "all") return true
      if (batchFilter === "active") return !item.error && item.prediction === "Active"
      if (batchFilter === "inactive") return !item.error && item.prediction === "Inactive"
      if (batchFilter === "error") return !!item.error
      return true
    })
  }

  const getSortedBatchResults = () => {
    const filtered = getFilteredBatchResults()
    return [...filtered].sort((a, b) => {
      if (a.error || b.error) return 0
      if (batchSort === "confidence-desc") return (b.confidence || 0) - (a.confidence || 0)
      if (batchSort === "confidence-asc") return (a.confidence || 0) - (b.confidence || 0)
      return 0
    })
  }

  const getHistory = (): HistoryItem[] => {
    try {
      return JSON.parse(localStorage.getItem("predictionHistory") || "[]")
    } catch {
      return []
    }
  }

  const saveHistory = (history: HistoryItem[]) => {
    localStorage.setItem("predictionHistory", JSON.stringify(history))
  }

  const addToHistory = (item: HistoryItem) => {
    const history = getHistory()
    history.unshift(item)
    if (history.length > 50) history.pop()
    saveHistory(history)
  }

  const loadHistory = () => {
    setHistoryVersion((v) => v + 1)
  }

  const clearHistoryData = () => {
    if (confirm("Are you sure you want to clear your entire prediction history?")) {
      localStorage.removeItem("predictionHistory")
      setHistoryVersion((v) => v + 1)
    }
  }

  return (
    <motion.div
      variants={stagger}
      initial="hidden"
      animate="show"
      className="min-h-screen text-stone-100"
    >
      <div className="relative z-10 w-full min-h-screen p-4 sm:p-6 lg:p-8 flex flex-col items-center pt-24">
        <div className="w-full max-w-4xl">

          {/* ── Header ── */}
          <motion.header variants={fadeUp} className="mb-10">
            <div className="flex items-center gap-2 mb-4">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs font-medium tracking-wide">
                <Crosshair className="w-3 h-3" />
                Pre-trained Model
              </span>
            </div>
            <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold tracking-tight text-stone-50 mb-3">
              <Brain className="inline-block w-8 h-8 mr-2 text-rose-500" />
              Alzheimer&apos;s Drug Screening
            </h1>
            <p className="text-base sm:text-lg text-stone-400 max-w-2xl">
              Predict compound bioactivity against Alzheimer&apos;s-related protein targets using our pre-trained QSAR model.
            </p>
          </motion.header>

          <motion.div variants={fadeUp}>
            <WorkflowBreadcrumb currentStep={3} />
          </motion.div>

          {/* ── Main card ── */}
          <motion.div
            variants={fadeUp}
            className="bg-stone-950/60 backdrop-blur-xl border border-stone-800/50 rounded-2xl shadow-2xl p-4 sm:p-6 lg:p-8"
          >
            {/* Tab navigation */}
            <div className="mb-8 border-b border-stone-800/50">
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
                          drawSmiles(e.target.value, "smiles-canvas")
                        }}
                        className="w-full bg-stone-900/50 border border-stone-800 rounded-xl p-3 text-stone-100 placeholder:text-stone-600 focus:ring-2 focus:ring-rose-500/40 focus:border-rose-500/50 transition font-mono"
                        placeholder="e.g., CCO"
                      />
                      <p className="text-xs text-stone-500 mt-1.5">
                        Enter a valid <SciTerm term="SMILES">SMILES</SciTerm> notation — e.g., CC(=O)Oc1ccccc1C(=O)O (Aspirin)
                      </p>

                      <label htmlFor="target-protein-select" className="block text-sm font-medium text-stone-300 mb-2 mt-6">
                        Target Protein
                      </label>
                      <select
                        id="target-protein-select"
                        value={targetProtein}
                        onChange={(e) => setTargetProtein(e.target.value)}
                        className="w-full bg-stone-900/50 border border-stone-800 rounded-xl p-3 text-stone-100 focus:ring-2 focus:ring-rose-500/40 focus:border-rose-500/50 transition"
                      >
                        <option value="All Targets">Full Disease Panel (All Targets)</option>
                        <option value="MAO-B">MAO-B</option>
                        <option value="COX-2">COX-2</option>
                        <option value="VISFATIN">VISFATIN</option>
                        <option value="BACE1">BACE1</option>
                        <option value="AChE">AChE</option>
                      </select>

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
                        <canvas ref={smilesCanvasRef} id="smiles-canvas"></canvas>
                      </div>
                    </div>
                  </div>

                  {/* Example compounds */}
                  <div className="mt-8">
                    <h3 className="text-sm font-medium text-stone-400 mb-3">Example Compounds</h3>
                    <div className="flex flex-wrap gap-2">
                      {[
                        { name: "Donepezil", smiles: "COC1=C(C=C2C(=C1)CC(C2=O)CC3CCN(CC3)CC4=CC=CC=C4)OC" },
                        { name: "Rivastigmine", smiles: "CCN(C)C(=O)OC1=CC=CC(=C1)[C@H](C)N(C)C" },
                        { name: "Galantamine", smiles: "CN1CC[C@@]23C=C[C@@H](C[C@@H]2OC4=C(C=CC(=C34)C1)OC)O" },
                        { name: "Memantine", smiles: "CC12CC3CC(C1)(CC(C3)(C2)N)C" },
                        { name: "Celecoxib", smiles: "CC1=CC=C(C=C1)C2=CC(=NN2C3=CC=C(C=C3)S(=O)(=O)N)C(F)(F)F" },
                        { name: "Tacrine", smiles: "C1CCC2=NC3=CC=CC=C3C(=C2C1)N" },
                        { name: "Rasagiline", smiles: "C#CCN[C@@H]1CCC2=CC=CC=C12" },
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

                  {singleError && <p role="alert" className="mt-4 text-sm text-rose-300">{singleError}</p>}
                  {/* Single results */}
                  {singleResults && (
                    <motion.div
                      variants={fadeUp}
                      initial="hidden"
                      animate="show"
                      className="mt-8"
                      aria-live="polite"
                    >
                      {Array.isArray(singleResults) ? (
                        <div className="overflow-x-auto bg-stone-900/30 rounded-xl border border-stone-800/50">
                          <table className="w-full text-left">
                            <thead className="bg-stone-900/50">
                              <tr>
                                <th className="p-3 text-sm font-medium text-stone-400">Target</th>
                                <th className="p-3 text-sm font-medium text-stone-400">Prediction</th>
                                <th className="p-3 text-sm font-medium text-stone-400">Confidence</th>
                              </tr>
                            </thead>
                            <tbody>
                              {singleResults.map((result, index) => {
                                const isActive = result.prediction === "Active"
                                return (
                                  <tr key={index} className="border-t border-stone-800/50">
                                    <td className="p-3 text-stone-200">{result.target_protein}</td>
                                    <td className={cn("p-3 font-bold", isActive ? "text-emerald-400" : "text-red-400")}>
                                      {result.error || result.prediction}
                                    </td>
                                    <td className="p-3 text-stone-300">
                                      {result.error ? "N/A" : `${(result.confidence * 100).toFixed(1)}%`}
                                    </td>
                                  </tr>
                                )
                              })}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <div
                          className={cn(
                            "p-5 rounded-xl border",
                            singleResults.prediction === "Active"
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
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                              <div>
                                <p className="text-xs text-stone-500 mb-1">Target</p>
                                <p className="font-semibold text-stone-200">{singleResults.target_protein}</p>
                              </div>
                              <div>
                                <p className="text-xs text-stone-500 mb-1">Prediction</p>
                                <p className={cn("font-bold text-lg", singleResults.prediction === "Active" ? "text-emerald-400" : "text-red-400")}>
                                  {singleResults.prediction}
                                </p>
                              </div>
                              <div>
                                <p className="text-xs text-stone-500 mb-1">Confidence</p>
                                <p className="font-bold text-lg text-stone-200">{(singleResults.confidence * 100).toFixed(1)}%</p>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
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
                    <label htmlFor="batch-smiles-input" className="block text-sm font-medium text-stone-300 mb-2">
                      Enter multiple <SciTerm term="SMILES">SMILES</SciTerm> (one per line) or upload a file
                    </label>
                    <textarea
                      id="batch-smiles-input"
                      rows={5}
                      value={batchSmiles}
                      onChange={(e) => setBatchSmiles(e.target.value)}
                      className="w-full bg-stone-900/50 border border-stone-800 rounded-xl p-3 text-stone-100 placeholder:text-stone-600 focus:ring-2 focus:ring-rose-500/40 focus:border-rose-500/50 transition font-mono text-sm"
                      placeholder="CCO&#10;CC(=O)Oc1ccccc1C(=O)O&#10;CN1C=NC2=C1C(=O)N(C(=O)N2C)C"
                    />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-6">
                    <div>
                      <label htmlFor="batch-file-input" className="block text-sm font-medium text-stone-300 mb-2">
                        Upload File (.txt, .xls, .xlsx)
                      </label>
                      <label
                        htmlFor="batch-file-input"
                        className="w-full flex items-center bg-stone-900/50 border border-stone-800 rounded-xl p-2.5 cursor-pointer hover:border-rose-500/50 transition-colors"
                      >
                        <span className="bg-rose-600 hover:bg-rose-500 text-white font-medium text-sm py-1.5 px-3 rounded-lg transition-colors">
                          Choose File
                        </span>
                        <span className="ml-3 text-sm text-stone-500 truncate">
                          {batchFile ? batchFile.name : "No file chosen"}
                        </span>
                      </label>
                      <input
                        type="file"
                        id="batch-file-input"
                        className="hidden"
                        accept=".txt,.xls,.xlsx"
                        onChange={handleFileUpload}
                      />
                    </div>
                    <div>
                      <label htmlFor="batch-target-protein-select" className="block text-sm font-medium text-stone-300 mb-2">
                        Target Protein
                      </label>
                      <select
                        id="batch-target-protein-select"
                        value={batchTargetProtein}
                        onChange={(e) => setBatchTargetProtein(e.target.value)}
                        className="w-full bg-stone-900/50 border border-stone-800 rounded-xl p-3 text-stone-100 focus:ring-2 focus:ring-rose-500/40 focus:border-rose-500/50 transition"
                      >
                        <option value="MAO-B">MAO-B</option>
                        <option value="COX-2">COX-2</option>
                        <option value="VISFATIN">VISFATIN</option>
                        <option value="BACE1">BACE1</option>
                        <option value="AChE">AChE</option>
                      </select>
                    </div>
                  </div>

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

                  {batchError && <p role="alert" className="mt-4 text-sm text-rose-300">{batchError}</p>}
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
                            {getSortedBatchResults().map((item, index) => {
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
                                    "bg-stone-900/30 p-3 rounded-xl border-l-4",
                                    isActive ? "border-emerald-500" : "border-red-500"
                                  )}
                                >
                                  <p className="font-mono text-sm break-all text-stone-300">{item.smiles}</p>
                                  <p className="mt-2">
                                    <span className="text-stone-500 text-sm">Prediction: </span>
                                    <strong className={isActive ? "text-emerald-400" : "text-red-400"}>
                                      {item.prediction}
                                    </strong>
                                  </p>
                                  <p className="text-sm text-stone-500">Confidence: {(item.confidence * 100).toFixed(1)}%</p>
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
                      onClick={clearHistoryData}
                      className="bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-red-400 font-medium py-2 px-4 rounded-lg flex items-center text-sm transition-colors"
                    >
                      Clear History
                    </button>
                  </div>
                  <div className="space-y-3">
                    {getHistory().length === 0 ? (
                      <div className="text-center py-12">
                        <Clock className="w-10 h-10 text-stone-700 mx-auto mb-3" />
                        <p className="text-stone-500">Your prediction history will appear here.</p>
                      </div>
                    ) : (
                      getHistory().map((item, index) => (
                        <div
                          key={index}
                          className="bg-stone-900/30 border border-stone-800/50 p-4 rounded-xl flex justify-between items-center hover:bg-stone-800/30 transition-colors"
                        >
                          <div>
                            <p className="font-medium text-stone-200 break-all">
                              {item.type === "single" ? item.smiles : `${item.results?.length} Compounds`}
                            </p>
                            <p className="text-sm text-stone-500">on {item.target}</p>
                          </div>
                          <p className="text-sm text-stone-600 whitespace-nowrap ml-4">{new Date(item.timestamp).toLocaleString()}</p>
                        </div>
                      ))
                    )}
                  </div>
                </motion.div>
              )}

              {/* ── About Tab ── */}
              {activeTab === "about-tab" && (
                <motion.div
                  key="about"
                  variants={fadeUp}
                  initial="hidden"
                  animate="show"
                  exit="hidden"
                  id="panel-about-tab"
                  role="tabpanel"
                >
                  <h2 className="text-xl font-bold text-stone-100 mb-4">About This Tool</h2>
                  <p className="text-stone-300 leading-relaxed mb-6">
                    This tool leverages a machine learning model to predict the bioactivity of chemical compounds against
                    key protein targets associated with Alzheimer&apos;s disease. By inputting a compound&apos;s{" "}
                     <SciTerm term="SMILES">SMILES</SciTerm> string, researchers can get interactive feedback on its
                     potential as an inhibitor, supporting early-stage screening in drug discovery.
                  </p>
                  <p className="text-sm text-stone-500">
                     Predictions are based on a pre-trained Alzheimer&apos;s disease model. The confidence value is a model score, not a calibrated probability or accuracy estimate; values closer to the decision threshold indicate higher uncertainty.
                  </p>
                </motion.div>
              )}

            </AnimatePresence>
          </motion.div>
        </div>
      </div>
    </motion.div>
  )
}
