"use client"

import { useEffect, useMemo, useState } from "react"
import { createPortal } from "react-dom"
import Link from "next/link"
import { FlaskConical, Database, Brain, Crosshair, ChevronRight, ChevronDown, Download, Loader2, X, Search, Table2, ArrowRight } from "lucide-react"
import { motion, AnimatePresence } from "framer-motion"
import SciTerm from "@/components/shared/SciTerm"
import { useKeyboardShortcuts } from "@/hooks/useKeyboardShortcuts"
import { computeErrorMessage, readComputeError } from "@/lib/compute-errors"
import { useAuth } from "@/lib/contexts/AuthContext"
import { cn } from "@/lib/utils"
import { collectionCell, collectionColumns, collectionCsv } from "./collectionCsv"
import { matchesChemblId, prepareCollection, type CollectionSummary } from "./collectionResult"

const EASE_OUT_QUART: [number, number, number, number] = [0.25, 1, 0.5, 1]

interface Collection extends ReturnType<typeof prepareCollection> {
  summary: CollectionSummary
  target: string
  threshold: number
  collectedAt: string
}

const exampleUniProtIDs = [
  { id: "P43490", name: "Human NAMPT (visfatin)" },
  { id: "P00533", name: "Human Epidermal Growth Factor Receptor (EGFR)" },
  { id: "P04629", name: "Human NTRK1 (TrkA)" },
  { id: "P08172", name: "Human Muscarinic acetylcholine receptor M2 (CHRM2)" },
  { id: "P27338", name: "Human Monoamine oxidase B" },
  { id: "P35354", name: "Human Cyclooxygenase-2" },
  { id: "P22303", name: "Human Acetylcholinesterase" },
  { id: "P56817", name: "Human Beta-secretase 1" },
]

const stagger = {
  hidden: {},
  show: { transition: { staggerChildren: 0.08 } },
}

const fadeUp = {
  hidden: { opacity: 0, y: 16 },
  show: { opacity: 1, y: 0, transition: { duration: 0.5, ease: EASE_OUT_QUART } },
}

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

export default function DataCollectionPage() {
  const { user, loading: authLoading } = useAuth()
  // Removed canvasRef - 3D background handled by global Background3D component
  const [changelogContent, setChangelogContent] = useState("")
  const [cachedChangelogHtml, setCachedChangelogHtml] = useState<string | null>(null)

  const [chartLibraryLoaded, setChartLibraryLoaded] = useState(false)
  const [Chart, setChart] = useState<any>(null)

  // Analysis state
  const [uniprotId, setUniprotId] = useState("P00533")
  const [handoffId, setHandoffId] = useState<string | null>(null)
  const [handoffTargetName, setHandoffTargetName] = useState<string | null>(null)
  const [handoffChemblTarget, setHandoffChemblTarget] = useState<string | null>(null)
  const [handoffSourceIds, setHandoffSourceIds] = useState<string[]>([])
  const [workspaceId, setWorkspaceId] = useState<string | null>(null)
  const [workspaceTargetId, setWorkspaceTargetId] = useState<string | null>(null)
  const [datasetSaveState, setDatasetSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle")
  const [activityType, setActivityType] = useState("IC50")
  const [activityThreshold, setActivityThreshold] = useState(10000)
  const [isAnalysisRunning, setIsAnalysisRunning] = useState(false)
  const [analysisStarted, setAnalysisStarted] = useState(false)
  const [logMessages, setLogMessages] = useState<Array<{ message: string; type: string }>>([
    { message: "Waiting to start analysis...", type: "info" },
  ])
  const [collection, setCollection] = useState<Collection | null>(null)
  const currentData = collection?.records ?? []
  const columns = useMemo(() => collectionColumns(collection?.records ?? []), [collection])
  const [showDataTable, setShowDataTable] = useState(false)
  const [tableSearch, setTableSearch] = useState("")
  const [sortColumn, setSortColumn] = useState("standard_value")
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc")

  useKeyboardShortcuts([
    {
      key: "Enter",
      ctrl: true,
      handler: () => {
        if (!isAnalysisRunning) runAnalysis()
      },
      ignoreInputs: false,
    },
    {
      key: "/",
      handler: () => {
        document.getElementById("uniprot-id")?.focus()
      },
    },
  ])

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const queryHandoff = params.get("handoff_id")
    if (queryHandoff) setHandoffId(queryHandoff)
    const queryWorkspace = params.get("workspace_id")
    if (queryWorkspace) setWorkspaceId(queryWorkspace)
    const queryWorkspaceTarget = params.get("workspace_target_id")
    if (queryWorkspaceTarget) setWorkspaceTargetId(queryWorkspaceTarget)
    const queryTarget = params.get("uniprot_id")
    if (queryTarget) setUniprotId(queryTarget.trim().toUpperCase())
    const targetName = params.get("target_name")
    if (targetName) setHandoffTargetName(targetName)
    const chemblTarget = params.get("chembl_target_id")
    if (chemblTarget) setHandoffChemblTarget(chemblTarget)
    const sourceIds = params.get("source_ids")
    if (sourceIds) setHandoffSourceIds(sourceIds.split(",").map((value) => value.trim()).filter(Boolean).slice(0, 5))
    const queryActivityType = params.get("activity_type")
    if (queryActivityType) setActivityType(queryActivityType.trim().toUpperCase())
    const queryThreshold = Number(params.get("threshold_nm"))
    if (Number.isFinite(queryThreshold) && queryThreshold > 0) setActivityThreshold(queryThreshold)
  }, [])

  useEffect(() => {
    const loadChartJS = async () => {
      try {
        const [
          { Chart: ChartJS },
          {
            CategoryScale,
            LinearScale,
            BarElement,
            BarController,
            DoughnutController,
            Title,
            Tooltip,
            Legend,
            ArcElement,
            PointElement,
            LineElement,
            ScatterController,
          },
          { Chart: ReactChart },
          zoomPlugin,
        ] = await Promise.all([
          import("chart.js"),
          import("chart.js"),
          import("react-chartjs-2"),
          import("chartjs-plugin-zoom"),
        ])

        ChartJS.register(
          CategoryScale,
          LinearScale,
          BarElement,
          BarController,
          DoughnutController,
          Title,
          Tooltip,
          Legend,
          ArcElement,
          PointElement,
          LineElement,
          ScatterController,
          zoomPlugin.default || zoomPlugin,
        )

        // Set Chart.js defaults
        ChartJS.defaults.color = "#FFFFFF"
        ChartJS.defaults.borderColor = "rgba(255, 255, 255, 0.25)"

        setChart(ReactChart)
        setChartLibraryLoaded(true)
      } catch (error) {
        console.error("Failed to load Chart.js:", error)
      }
    }

    loadChartJS()
  }, [])

  // Parse changelog text with custom markdown
  const parseChangelogText = (text: string) => {
    const lines = text.split("\n")
    let html = ""
    let inList = false
    let inCodeBlock = false
    let codeBlockContent = ""

    for (const line of lines) {
      if (line.trim() === "```") {
        if (inCodeBlock) {
          html += `<pre><code>${codeBlockContent.trim()}</code></pre>`
          codeBlockContent = ""
        }
        inCodeBlock = !inCodeBlock
        continue
      }

      if (inCodeBlock) {
        codeBlockContent += line + "\n"
        continue
      }

      if (inList && !line.trim().startsWith("- ")) {
        html += "</ul>"
        inList = false
      }

      if (line.startsWith("### ")) {
        html += `<h3>${line.substring(4)}</h3>`
      } else if (line.startsWith("- ")) {
        if (!inList) {
          html += "<ul>"
          inList = true
        }
        let formattedLine = line.substring(2)
        formattedLine = formattedLine
          .replace(/\*(.*?)\*/g, "<strong>$1</strong>")
          .replace(/_(.*?)_/g, "<em>$1</em>")
          .replace(/~(.*?)~/g, "<s>$1</s>")
        html += `<li>${formattedLine}</li>`
      } else if (line.trim() !== "") {
        let formattedLine = line
        formattedLine = formattedLine
          .replace(/\*(.*?)\*/g, "<strong>$1</strong>")
          .replace(/_(.*?)_/g, "<em>$1</em>")
          .replace(/~(.*?)~/g, "<s>$1</s>")
        html += `<p>${formattedLine}</p>`
      }
    }

    if (inList) html += "</ul>"
    return html
  }

  // Show changelog modal
  const showChangelog = async () => {
    if (cachedChangelogHtml) {
      setChangelogContent(cachedChangelogHtml)
      return
    }

    const changelogUrl = "/changelog.txt"
    setChangelogContent('<p class="text-center text-muted-foreground">Loading...</p>')

    try {
      const response = await fetch(changelogUrl)
      if (!response.ok) {
        throw new Error(`Network response was not ok. Status: ${response.status}`)
      }
      const text = await response.text()
      const parsedHtml = parseChangelogText(text)
      setCachedChangelogHtml(parsedHtml)
      setChangelogContent(parsedHtml)
    } catch (error) {
      console.error("Failed to fetch changelog:", error)
      setChangelogContent(
        '<p class="text-destructive">Could not load changelog. Check network access, then reopen changelog.</p>',
      )
    }
  }

  // Log message function
  const logMessage = (message: string, type = "info") => {
    setLogMessages((prev) => [...prev, { message, type }])
  }

  // Fetch SSE directly so HTTP failures can be distinguished from stream errors.
  const runAnalysis = async () => {
    if (isAnalysisRunning) return
    setIsAnalysisRunning(true)
    setAnalysisStarted(true)
    setLogMessages([])
    setCollection(null)
    setTableSearch("")
    setDatasetSaveState("idle")

    try {
      logMessage("Starting ChEMBL data collection...", "info")

      const params = new URLSearchParams({
        uniprot_id: uniprotId,
        activity_type: activityType,
        threshold: activityThreshold.toString(),
      })

      const response = await fetch(`/DataCollection/results?${params}`, {
        headers: { Accept: "text/event-stream" },
        cache: "no-store",
      })
      if (!response.ok) throw new Error(await readComputeError(response))
      if (!response.body || !response.headers.get("content-type")?.includes("text/event-stream")) {
        throw new Error("ChEMBL collection returned an invalid response.")
      }

      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
      let buffer = ""
      try {
        for (;;) {
          const { value, done } = await reader.read()
          if (done) break
          buffer += value
          let separator = buffer.indexOf("\n\n")
          while (separator !== -1) {
            const frame = buffer.slice(0, separator)
            buffer = buffer.slice(separator + 2)
            separator = buffer.indexOf("\n\n")
            // Flask emits one JSON data line per frame.
            if (!frame.startsWith("data:")) continue
            const payload = JSON.parse(frame.slice(5))
            if (payload.type === "error") {
              throw new Error(payload.message || "ChEMBL collection failed.")
            }
            if (typeof payload.message === "string") logMessage(payload.message, payload.type)
            if (payload.type !== "result" || !Array.isArray(payload.data)) continue
            const result = prepareCollection(payload.data, payload.summary, activityType)
            setCollection({ ...result, summary: payload.summary, target: uniprotId.trim().toUpperCase(),
              threshold: activityThreshold, collectedAt: new Date().toISOString() })
            setSortColumn(result.transformed)
            setSortDirection("desc")
            if (!result.records.length) logMessage("No compound groups met the activity and structure criteria.", "info")
            return
          }
        }
      } finally {
        await reader.cancel().catch(() => {})
      }

      throw new Error("The ChEMBL connection closed before results arrived. Please try again.")
    } catch (error) {
      logMessage(computeErrorMessage(error, "Could not connect to ChEMBL collection. Check your connection and try again."), "error")
    } finally {
      setIsAnalysisRunning(false)
    }
  }

  // Download CSV function
  const downloadCSV = () => {
    if (!collection || currentData.length === 0) {
      logMessage("No data to download.", "error")
      return
    }

    const blob = new Blob([collectionCsv(currentData)], { type: "text/csv;charset=utf-8" })
    const a = document.createElement("a")
    a.href = URL.createObjectURL(blob)
    a.download = `chembl_unique_compounds_${collection.target}.csv`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  const saveDatasetToWorkspace = async () => {
    if (!user || !workspaceId || !workspaceTargetId || !collection || currentData.length === 0) return
    if (!window.confirm("Save this collected ChEMBL dataset to the QSAR Study Workspace for later training?")) return
    setDatasetSaveState("saving")
    try {
      const response = await fetch(`/api/target-intelligence/workspaces/${workspaceId}/datasets`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspace_target_id: workspaceTargetId,
          records: currentData,
          collection_config: {
            ...collection.summary, uniprot_id: collection.target, activity_type: collection.activityType,
            threshold_nm: collection.threshold, collected_at: collection.collectedAt,
          },
        }),
      })
      const payload = await response.json()
      if (!response.ok) throw new Error(payload.error || "Unable to save collected dataset")
      setDatasetSaveState("saved")
      logMessage(`Saved dataset version ${payload.dataset.dataset_version} to the QSAR Study Workspace.`, "success")
    } catch (reason) {
      setDatasetSaveState("error")
      logMessage(reason instanceof Error ? reason.message : "Unable to save collected dataset", "error")
    }
  }

  // Chart data preparation
  const getActivityChartData = () => {
    const points = currentData.map(row => collection && row[collection.transformed])
      .filter((point): point is number => typeof point === "number" && Number.isFinite(point))
    if (points.length === 0) return { labels: [], datasets: [] }

    const min = Math.floor(points.reduce((a, b) => Math.min(a, b)))
    const max = Math.ceil(points.reduce((a, b) => Math.max(a, b)))
    const numBins = Math.min(20, Math.max(1, max - min))
    const binWidth = (max - min) / numBins || 1
    const bins = Array(numBins).fill(0)
    const labels = Array(numBins)
      .fill(0)
      .map((_, i) => (min + i * binWidth).toFixed(1))

    points.forEach((val) => {
      const binIndex = Math.min(numBins - 1, Math.floor((val - min) / binWidth))
      if (binIndex >= 0) bins[binIndex]++
    })

    return {
      labels,
      datasets: [
        {
          label: "Frequency",
          data: bins,
          backgroundColor: "rgba(220, 38, 38, 0.6)",
        },
      ],
    }
  }

  const getDrugLikenessChartData = () => {
    const drugLikeCount = currentData.filter((d) => d.Drug_like === true).length
    const nonDrugLikeCount = currentData.length - drugLikeCount

    return {
      labels: ["Drug-like", "Non-drug-like"],
      datasets: [
        {
          data: [drugLikeCount, nonDrugLikeCount],
          backgroundColor: ["#dc2626", "#4b5563"],
          borderWidth: 0,
        },
      ],
    }
  }

  const getScatterChartData = () => {
    const scatterData = currentData.map((d) => ({
      x: d.MW,
      y: d.LogP,
      id: d.molecule_chembl_id,
    }))

    return {
      datasets: [
        {
          label: "Compounds",
          data: scatterData,
          backgroundColor: "rgba(220, 38, 38, 0.6)",
        },
      ],
    }
  }

  // Summary calculations
  const getSummaryStats = () => {
    const total = currentData.length
    const active = currentData.filter((d) => d.bioactivity_class === "Active").length
    const drugLike = currentData.filter((d) => d.Drug_like === true).length
    const leadLike = currentData.filter((d) => d.Lead_like === true).length

    return {
      total,
      active,
      activePercent: ((active / total) * 100 || 0).toFixed(1),
      drugLike,
      drugLikePercent: ((drugLike / total) * 100 || 0).toFixed(1),
      leadLike,
      leadLikePercent: ((leadLike / total) * 100 || 0).toFixed(1),
    }
  }

  // Removed all 3D background code - handled by global Background3D component

  const summaryStats = getSummaryStats()
  const policyText = collection && (
    <p className="text-sm text-stone-300">
      Each row represents one target and curated canonical SMILES. The concentration is the median of
      positive = and ~ measurements in nM. Point values up to {collection.threshold.toLocaleString()} nM
      support Active. A lower bound at
      or above the cutoff supports Inactive and an upper bound at or below it supports Active.
      A group supported only by bounds has a class and an empty concentration. Groups with conflicting
      classes or no decisive measurement are excluded. Assay fields describe the representative measurement.
      CSV download and Study save include all retained rows.
    </p>
  )
  const tableRows = useMemo(() => {
    if (!showDataTable || !collection) return []
    const query = tableSearch.toLowerCase()
    return collection.records.filter(row => matchesChemblId(row, query))
      .sort((a, b) => {
        const left = a[sortColumn]
        const right = b[sortColumn]
        if (left == null) return right == null ? 0 : 1
        if (right == null) return -1
        const order = typeof left === "number" && typeof right === "number"
          ? left - right : collectionCell(left).localeCompare(collectionCell(right))
        return sortDirection === "asc" ? order : -order
      })
  }, [collection, showDataTable, sortColumn, sortDirection, tableSearch])

  const [advancedOpen, setAdvancedOpen] = useState(false)

  return (
    <>
      <div className="relative z-10 min-h-screen px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
        <motion.div
          initial="hidden"
          animate="show"
          variants={stagger}
          className="max-w-5xl mx-auto"
        >
          {/* Page Header */}
          <motion.header variants={fadeUp} className="text-center mb-10">
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs font-semibold tracking-wider uppercase mb-4">
              <FlaskConical className="w-3.5 h-3.5" />
              Data Collection
            </div>
            <h1
              className="text-3xl sm:text-4xl md:text-5xl font-bold tracking-tight text-white mb-3"
              style={{ fontFamily: "var(--font-heading)" }}
            >
              <SciTerm term="ChEMBL">ChEMBL</SciTerm> Target Explorer
            </h1>
            <p className="text-base sm:text-lg text-stone-400 max-w-2xl mx-auto">
              Query and analyze bioactivity data for protein targets from the ChEMBL database.
            </p>
          </motion.header>

          <motion.div variants={fadeUp}>
            <WorkflowBreadcrumb currentStep={1} />
          </motion.div>

          {handoffTargetName && (
            <motion.section variants={fadeUp} className="mb-6 rounded-2xl border border-rose-500/25 bg-rose-500/5 p-5" aria-label="Target Intelligence handoff">
              <p className="text-xs font-semibold uppercase tracking-wider text-rose-300">Target Intelligence handoff</p>
              <h2 className="mt-1 text-lg font-semibold text-white">{handoffTargetName}</h2>
              <p className="mt-2 text-sm text-stone-400">The selected target was prefilled from a literature-guided report. Review the identifiers and thresholds before starting data retrieval.</p>
              <div className="mt-3 flex flex-wrap gap-2 text-xs text-stone-300">
                {handoffId && <span className="rounded-full border border-stone-700 px-2.5 py-1">Handoff: {handoffId}</span>}
                {workspaceId && <span className="rounded-full border border-emerald-500/25 px-2.5 py-1 text-emerald-200">Study workspace: {workspaceId.slice(0, 8)}…</span>}
                {workspaceTargetId && <span className="rounded-full border border-emerald-500/25 px-2.5 py-1 text-emerald-200">Selected target snapshot linked</span>}
                <span className="rounded-full border border-stone-700 px-2.5 py-1">UniProt: {uniprotId}</span>
                {handoffChemblTarget && <span className="rounded-full border border-stone-700 px-2.5 py-1">ChEMBL: {handoffChemblTarget}</span>}
                {handoffSourceIds.length > 0 && <span className="rounded-full border border-stone-700 px-2.5 py-1">Sources: {handoffSourceIds.join(", ")}</span>}
              </div>
            </motion.section>
          )}

          {/* Parameters Card */}
          <div className="space-y-6">
            <motion.section
              variants={fadeUp}
              className="bg-stone-950/60 backdrop-blur-xl border border-stone-800/50 rounded-2xl p-6 sm:p-8 shadow-2xl"
            >
              <div className="mb-6">
                <h2
                  className="text-xl font-semibold text-white"
                  style={{ fontFamily: "var(--font-heading)" }}
                >
                  Step 1: Select target and thresholds
                </h2>
                <p className="text-sm text-stone-400 mt-1">
                  Start with target protein and default assay settings.
                </p>
              </div>

              <div className="space-y-5">
                {/* UniProt ID Input */}
                <div>
                  <label htmlFor="uniprot-id" className="block text-sm font-medium text-stone-300 mb-1.5">
                    <SciTerm term="UniProt">UniProt ID</SciTerm>
                  </label>
                  <input
                    type="text"
                    id="uniprot-id"
                    value={uniprotId}
                    onChange={(e) => setUniprotId(e.target.value)}
                    className="block w-full bg-stone-900/60 border border-stone-700/50 rounded-xl px-4 py-3 text-white placeholder:text-stone-600 focus:outline-none focus:ring-2 focus:ring-rose-500/40 focus:border-rose-500/40 transition-all duration-200"
                    placeholder="e.g., P56817"
                  />
                  <p className="text-xs text-stone-500 mt-2">
                    Enter a <SciTerm term="UniProt">UniProt</SciTerm> accession ID (e.g., P56817 for{" "}
                    <SciTerm term="BACE1">BACE1</SciTerm>, P22303 for{" "}
                    <SciTerm term="AChE">AChE</SciTerm>). The examples below include human targets from several research areas.
                  </p>
                </div>

                {/* Example UniProt IDs */}
                <div>
                  <label className="block text-sm font-medium text-stone-300 mb-2">
                    Example <SciTerm term="UniProt">UniProt</SciTerm> IDs
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {exampleUniProtIDs.map((example) => (
                      <button
                        key={example.id}
                        onClick={() => setUniprotId(example.id)}
                        className={cn(
                          "group relative text-left px-4 py-2.5 rounded-xl text-sm transition-all duration-200",
                          "bg-stone-900/50 border border-stone-800/50 hover:border-rose-500/30",
                          "hover:bg-stone-800/50 hover:shadow-[0_0_20px_rgba(225,29,72,0.05)]",
                          uniprotId === example.id && "border-rose-500/40 bg-rose-500/5"
                        )}
                      >
                        <span
                          className={cn(
                            "font-mono font-semibold text-sm",
                            uniprotId === example.id ? "text-rose-400" : "text-stone-300 group-hover:text-rose-400"
                          )}
                        >
                          {example.id}
                        </span>
                        <span className="text-stone-500 ml-1.5">— {example.name}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Advanced Options */}
                <div className="rounded-xl border border-stone-800/40 bg-stone-900/30 overflow-hidden">
                  <button
                    onClick={() => setAdvancedOpen(!advancedOpen)}
                    className="flex items-center gap-2 w-full px-4 py-3 text-sm font-medium text-stone-400 hover:text-stone-200 transition-colors"
                  >
                    <ChevronDown
                      className={cn(
                        "w-4 h-4 transition-transform duration-200",
                        advancedOpen && "rotate-180"
                      )}
                    />
                    Advanced options
                  </button>
                  <AnimatePresence initial={false}>
                    {advancedOpen && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: "auto", opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.25, ease: EASE_OUT_QUART }}
                        className="overflow-hidden"
                      >
                        <div className="px-4 pb-4 space-y-4 border-t border-stone-800/30 pt-4">
                          <div>
                            <label htmlFor="activity-type" className="block text-sm font-medium text-stone-300 mb-1.5">
                              Activity Type (e.g., <SciTerm term="IC50">IC50</SciTerm>)
                            </label>
                            <input
                              type="text"
                              id="activity-type"
                              value={activityType}
                              onChange={(e) => setActivityType(e.target.value)}
                              className="block w-full bg-stone-900/60 border border-stone-700/50 rounded-xl px-4 py-3 text-white placeholder:text-stone-600 focus:outline-none focus:ring-2 focus:ring-rose-500/40 focus:border-rose-500/40 transition-all duration-200"
                            />
                          </div>
                          <div>
                            <label htmlFor="activity-threshold" className="block text-sm font-medium text-stone-300 mb-1.5">
                              Activity Threshold (nM)
                            </label>
                            <input
                              type="number"
                              id="activity-threshold"
                              value={activityThreshold}
                              onChange={(e) => setActivityThreshold(Number(e.target.value))}
                              className="block w-full bg-stone-900/60 border border-stone-700/50 rounded-xl px-4 py-3 text-white placeholder:text-stone-600 focus:outline-none focus:ring-2 focus:ring-rose-500/40 focus:border-rose-500/40 transition-all duration-200"
                            />
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>

              {/* Run Analysis Button */}
              <div className="mt-8">
                <button
                  onClick={runAnalysis}
                  disabled={isAnalysisRunning}
                  className={cn(
                    "w-full font-semibold py-3.5 px-6 rounded-xl flex items-center justify-center gap-2 text-sm transition-all duration-300",
                    isAnalysisRunning
                      ? "bg-stone-800 border border-stone-700 text-stone-500 cursor-not-allowed"
                      : "bg-gradient-to-r from-rose-600 to-red-500 text-white border-0 hover:shadow-[0_4px_24px_rgba(225,29,72,0.35)] hover:brightness-110 active:scale-[0.98]"
                  )}
                >
                  {isAnalysisRunning ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Running Analysis…
                    </>
                  ) : (
                    <>
                      Run Analysis
                      <span className="flex items-center gap-1 text-xs opacity-60 ml-2">
                        <kbd className="px-1.5 py-0.5 border border-white/20 rounded text-[10px]">Ctrl</kbd>
                        <span>+</span>
                        <kbd className="px-1.5 py-0.5 border border-white/20 rounded text-[10px]">Enter</kbd>
                      </span>
                    </>
                  )}
                </button>
              </div>
            </motion.section>

            {/* Analysis Log */}
            <AnimatePresence>
              {analysisStarted && (
                <motion.div
                  initial={{ opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.4, ease: EASE_OUT_QUART }}
                  className="bg-stone-950/60 backdrop-blur-xl border border-stone-800/50 rounded-2xl p-6 sm:p-8 shadow-2xl"
                >
                  <h2
                    className="text-lg font-semibold text-white mb-4"
                    style={{ fontFamily: "var(--font-heading)" }}
                  >
                    Analysis Log
                  </h2>
                  <div className="max-h-72 bg-black/30 rounded-xl border border-stone-800/40 overflow-y-auto" aria-live="polite">
                    <div className="p-4 space-y-1.5 font-mono text-xs">
                      {logMessages.map((log, index) => {
                        const icon = log.type === "success" ? "✅" : log.type === "error" ? "❌" : "⏳"
                        return (
                          <p
                            key={index}
                            className={cn(
                              "py-0.5",
                              log.type === "success" && "text-emerald-400",
                              log.type === "error" && "text-red-400",
                              log.type !== "success" && log.type !== "error" && "text-stone-500"
                            )}
                          >
                            {icon} {log.message}
                          </p>
                        )
                      })}
                    </div>
                  </div>
                  {currentData.length > 0 && (
                    <button
                      onClick={downloadCSV}
                      className="w-full mt-5 flex items-center justify-center gap-2 bg-stone-900/60 border border-stone-700/50 hover:border-rose-500/30 hover:bg-stone-800/50 text-stone-300 hover:text-white font-medium py-2.5 px-4 rounded-xl text-sm transition-all duration-200"
                    >
                      <Download className="w-4 h-4" />
                      Download CSV
                    </button>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Results Section */}
          <AnimatePresence>
            {collection && (
              <motion.div
                initial={{ opacity: 0, y: 24 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, ease: EASE_OUT_QUART }}
                className="mt-8 space-y-6"
              >
                {/* Summary Cards */}
                <section aria-label="Results Summary" className="bg-stone-950/60 backdrop-blur-xl border border-stone-800/50 rounded-2xl p-6 sm:p-8 shadow-2xl">
                  <h2
                    className="text-lg font-semibold text-white mb-5"
                    style={{ fontFamily: "var(--font-heading)" }}
                  >
                    Results Summary
                  </h2>
                  {policyText}
                  <p className="mb-5 mt-2 text-sm text-stone-400">
                    {collection.summary.input_rows} source measurements ·{" "}
                    {collection.summary.invalid_activity_rows} measurements with missing or invalid activity values ·{" "}
                    {collection.summary.exclusion_counts.unsupported_relation} measurements with unsupported qualifiers ·{" "}
                    {collection.summary.exclusion_counts.invalid_units} measurements with unusable units ·{" "}
                    {collection.summary.invalid_smiles_rows} measurements with missing or invalid structures
                  </p>
                  <p className="mb-5 text-sm text-stone-400">
                    {currentData.length} retained groups ·{" "}
                    {collection.summary.conflicting_duplicate_groups} conflicting groups ·{" "}
                    {collection.summary.ambiguous_groups_dropped} groups with inconclusive bounds only
                  </p>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
                    {[
                      {
                        label: "Unique Compounds",
                        value: summaryStats.total,
                        sub: null,
                        color: "border-rose-500/50 text-rose-400",
                      },
                      {
                        label: "Active",
                        value: summaryStats.active,
                        sub: `${summaryStats.activePercent}%`,
                        color: "border-emerald-500/50 text-emerald-400",
                      },
                      {
                        label: "Drug-like",
                        value: summaryStats.drugLike,
                        sub: `${summaryStats.drugLikePercent}%`,
                        color: "border-purple-500/50 text-purple-400",
                      },
                      {
                        label: "Lead-like",
                        value: summaryStats.leadLike,
                        sub: `${summaryStats.leadLikePercent}%`,
                        color: "border-amber-500/50 text-amber-400",
                      },
                    ].map((stat) => (
                      <div
                        key={stat.label}
                        className={cn(
                          "bg-stone-900/40 rounded-xl border-l-[3px] p-4",
                          stat.color.split(" ")[0]
                        )}
                      >
                        <p className="text-xs text-stone-500 font-medium mb-1">{stat.label}</p>
                        <p className={cn("text-2xl font-bold tabular-nums", stat.color.split(" ")[1])}>
                          {stat.value}
                        </p>
                        {stat.sub && (
                          <p className="text-xs text-stone-600 mt-0.5">{stat.sub}</p>
                        )}
                      </div>
                    ))}
                  </div>
                </section>

                {/* Visualizations */}
                <div className="bg-stone-950/60 backdrop-blur-xl border border-stone-800/50 rounded-2xl p-6 sm:p-8 shadow-2xl">
                  <div className="flex justify-between items-center mb-6">
                    <h2
                      className="text-lg font-semibold text-white"
                      style={{ fontFamily: "var(--font-heading)" }}
                    >
                      Visualizations
                    </h2>
                  </div>

                  {!chartLibraryLoaded ? (
                    <div className="flex items-center justify-center h-72 text-stone-500">
                      <div className="text-center">
                        <Loader2 className="w-8 h-8 animate-spin mx-auto mb-3 text-rose-500/50" />
                        <p className="text-sm">Loading charts…</p>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 sm:gap-8">
                      <div className="h-72">
                        <h3 className="text-sm font-medium text-stone-400 mb-3 text-center">
                          Point activity distribution ({collection.transformed})
                        </h3>
                        {Chart && (
                          <Chart
                            type="bar"
                            data={getActivityChartData()}
                            options={{
                              responsive: true,
                              maintainAspectRatio: false,
                              plugins: {
                                legend: { display: false },
                                tooltip: { enabled: true },
                              },
                              scales: {
                                x: { title: { display: true, text: collection.transformed } },
                                y: { beginAtZero: true },
                              },
                            }}
                          />
                        )}
                      </div>
                      <div className="h-72">
                        <h3 className="text-sm font-medium text-stone-400 mb-3 text-center">Drug-likeness</h3>
                        {Chart && (
                          <Chart
                            type="doughnut"
                            data={getDrugLikenessChartData()}
                            options={{
                              responsive: true,
                              maintainAspectRatio: false,
                              plugins: {
                                legend: { position: "bottom" },
                              },
                            }}
                          />
                        )}
                      </div>
                      <div className="md:col-span-2 h-96">
                        <h3 className="text-sm font-medium text-stone-400 mb-3 text-center">Molecular Weight vs. LogP</h3>
                        {Chart && (
                          <Chart
                            type="scatter"
                            data={getScatterChartData()}
                            options={{
                              responsive: true,
                              maintainAspectRatio: false,
                              scales: {
                                x: {
                                  type: "linear",
                                  position: "bottom",
                                  title: { display: true, text: "Molecular Weight" },
                                },
                                y: { title: { display: true, text: "LogP" } },
                              },
                              plugins: {
                                tooltip: {
                                  callbacks: {
                                    label: (context: any) =>
                                      `ID: ${context.raw.id}, MW: ${context.parsed.x}, LogP: ${context.parsed.y}`,
                                  },
                                },
                              },
                            }}
                          />
                        )}
                      </div>
                    </div>
                  )}

                  <div className="mt-8">
                    <button
                      onClick={() => setShowDataTable(true)}
                      className="w-full flex items-center justify-center gap-2 bg-stone-900/60 border border-stone-700/50 hover:border-rose-500/30 hover:bg-stone-800/50 text-stone-300 hover:text-white font-medium py-3 px-4 rounded-xl text-sm transition-all duration-200"
                    >
                      <Table2 className="w-4 h-4" />
                      Show Data Table
                    </button>
                  </div>

                  {currentData.length > 0 && (
                    <div className="mt-5 p-4 rounded-xl border border-stone-800/40 bg-stone-900/30 text-center">
                      <p className="text-sm text-stone-500 mb-2">Download the compound CSV to use it in ModelBench.</p>
                      <Link
                        href="/ModelBench"
                        className="inline-flex items-center gap-1.5 text-sm font-medium text-rose-400 hover:text-rose-300 transition-colors"
                      >
                        Next: Train Models <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                      {user && workspaceId && workspaceTargetId && <button type="button" onClick={() => void saveDatasetToWorkspace()} disabled={datasetSaveState === "saving" || datasetSaveState === "saved"} className="ml-3 inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/30 px-3 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/10 disabled:opacity-60">{datasetSaveState === "saving" ? "Saving dataset…" : datasetSaveState === "saved" ? "Dataset saved to workspace" : "Save dataset to Study Workspace"}</button>}
                      {!authLoading && !user && <Link href="/login?next=%2FTargetModelingWorkspace" className="ml-3 text-xs text-violet-200 underline">Sign in to save datasets to a Study</Link>}
                    </div>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      </div>

      {/* Data Table Modal — portalled to body to escape header stacking context */}
      {typeof document !== "undefined" && createPortal(
      <AnimatePresence>
        {showDataTable && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-0 z-[9998] bg-black/70 backdrop-blur-sm"
              onClick={() => setShowDataTable(false)}
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.25, ease: EASE_OUT_QUART }}
              className="fixed inset-4 sm:inset-8 lg:inset-12 z-[9999] bg-stone-950 border border-stone-800/50 rounded-2xl flex flex-col shadow-2xl overflow-hidden"
              role="dialog"
              aria-modal="true"
              aria-label="Compound Data Table"
            >
              <div className="p-5 border-b border-stone-800/50 flex justify-between items-center">
                <div className="flex-1 flex items-center gap-4">
                  <h2
                    className="text-lg font-semibold text-white whitespace-nowrap"
                    style={{ fontFamily: "var(--font-heading)" }}
                  >
                    Compound Data
                  </h2>
                  <div className="relative max-w-sm flex-1">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-600" />
                    <input
                      type="text"
                      id="table-search"
                      value={tableSearch}
                      onChange={(e) => setTableSearch(e.target.value)}
                      className="w-full bg-stone-900/60 border border-stone-700/50 rounded-xl pl-9 pr-10 py-2 text-sm text-white placeholder:text-stone-600 focus:outline-none focus:ring-2 focus:ring-rose-500/40 focus:border-rose-500/40 transition-all duration-200"
                      placeholder="Search by ChEMBL ID…"
                    />
                    <kbd className="absolute right-3 top-1/2 -translate-y-1/2 px-1.5 py-0.5 border border-stone-700 rounded text-[10px] text-stone-600">
                      /
                    </kbd>
                  </div>
                  <span className="text-xs text-stone-600 whitespace-nowrap">
                    {tableRows.length} of {currentData.length} groups
                  </span>
                </div>
                <div className="ml-4 flex items-center gap-2">
                  <button
                    onClick={downloadCSV}
                    className="p-2 rounded-lg bg-stone-800/50 hover:bg-stone-700/50 border border-stone-700/50 text-stone-400 hover:text-white transition-colors"
                    aria-label="Download CSV"
                    title="Download CSV"
                  >
                    <Download className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => setShowDataTable(false)}
                    className="p-2 rounded-lg hover:bg-stone-800/60 text-stone-500 hover:text-white transition-colors"
                    aria-label="Close data table"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>
              <div className="px-5 py-3">{policyText}</div>
              <div className="flex-grow overflow-auto">
                <table className="min-w-full divide-y divide-stone-800/50">
                  <thead className="bg-stone-900/80 sticky top-0 backdrop-blur-sm">
                    <tr>
                      {columns.map((header) => (
                          <th
                            key={header}
                            className={cn(
                              "px-4 py-3 text-left text-[11px] font-semibold text-stone-400 uppercase tracking-wider whitespace-nowrap cursor-pointer hover:text-white transition-colors",
                              header === collection?.transformed && "normal-case",
                              header.toLowerCase() === "smiles" && "max-w-[200px]"
                            )}
                            onClick={() => {
                              if (sortColumn === header) {
                                setSortDirection(sortDirection === "asc" ? "desc" : "asc")
                              } else {
                                setSortColumn(header)
                                setSortDirection("desc")
                              }
                            }}
                          >
                            {header.replace(/_/g, " ")}
                            {sortColumn === header && (
                              <span className="ml-1.5 text-rose-400">{sortDirection === "asc" ? "▲" : "▼"}</span>
                            )}
                          </th>
                        ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-800/30">
                    {tableRows.map(row => (
                        <tr key={JSON.stringify([row.uniprot_id, row.curated_smiles])} className="hover:bg-stone-800/20 transition-colors">
                          {columns.map((key) => (
                            <td
                              key={key}
                              className={cn(
                                "px-4 py-3 text-sm text-stone-300 font-mono tabular-nums",
                                key.toLowerCase() === "smiles"
                                  ? "max-w-[200px] truncate"
                                  : "whitespace-nowrap"
                              )}
                              title={key.toLowerCase() === "smiles" ? collectionCell(row[key]) : undefined}
                            >
                              {key === "activity_measurements" ? (
                                <details>
                                  <summary className="cursor-pointer">{row.activity_measurements.length} measurements</summary>
                                  {row.activity_measurements.map((item, i) => (
                                    <div key={i}>{item.molecule_chembl_id} {item.standard_relation} {item.standard_value} {item.standard_units}</div>
                                  ))}
                                </details>
                              ) : collectionCell(row[key])}
                            </td>
                          ))}
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>,
      document.body
      )}
    </>
  )
}
