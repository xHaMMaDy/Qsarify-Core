"use client"

import { ChangeEvent, FormEvent, useCallback, useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { AlertTriangle, ArrowRight, BookOpen, Check, CheckCircle2, ChevronDown, Clock3, Copy, ExternalLink, FileText, Loader2, LockKeyhole, MessageCircle, RotateCcw, Search, Send, ShieldCheck, Sparkles, Target, Trash2, UserRound, X } from "lucide-react"
import { useAuth } from "@/lib/contexts/AuthContext"
import { saveAnonymousReport } from "@/lib/target-intelligence/anonymous-storage"
import TargetStudyDialog, { type StudyChoice } from "@/components/target-intelligence/TargetStudyDialog"

type CapabilityState = {
  enabled: boolean
  access_mode: "public" | "authenticated_only"
  chat_layout?: "inline" | "docked"
  configuration_pending?: boolean
}

type QueryIntent = {
  status: "SUPPORTED" | "NEEDS_CLARIFICATION" | "OUT_OF_SCOPE"
  message: string
  normalized_question: string
  clarifying_questions: string[]
  detected_concepts: string[]
}

type TargetResult = {
  rank: number
  canonical_name: string
  identifiers: { uniprot: string | null; chembl_target: string | null }
  gene_symbols: string[]
  scores: {
    biological_relevance: number | null
    evidence_quality: number | null
    qsar_readiness: number | null
    composite: number | null
    confidence: string
    labels: string[]
    explanations: {
      literature_hits: number
      unique_source_count?: number
      scoring_hits?: number
      chembl_activity_count: number | null
      reviewed_human_uniprot: boolean
      chembl_status?: string
      chembl_activity_status?: string
      composite_unavailable_reason?: string
    }
  }
  evidence: string[]
  missing_data: string[]
  limitations: string[]
  normalization?: { status: "canonical_candidate" | "contextual_or_ambiguous" | "review_required"; confidence?: string; evidence_role?: string }
}

type ExtractedEvidenceItem = {
  source_id: string
  claim: string
  polarity: "supporting" | "contradictory" | "neutral" | "uncertain"
  species: string
  model_system: string
}

type ExtractedTarget = {
  name: string
  aliases: string[]
  uniprot_accession: string | null
  mechanism: string
  confidence: number
  evidence: ExtractedEvidenceItem[]
}

type Report = {
  report_version?: string
  query: { question: string; retrieved_at: string }
  targets: TargetResult[]
  provenance: {
    sources: Array<{ stable_id: string; title: string | null; url: string | null; evidence_tier: string }>
    source_errors: Array<{ source_type: string; error: string }>
    llm_harness?: { primary?: { model?: string }; escalated?: boolean; verifier_used?: boolean; status?: string }
  }
  evidence_extraction?: { targets: ExtractedTarget[]; warnings: string[] }
  limitations: string[]
  safety_notice: string
  query_intent?: QueryIntent
}

type ChatMessage = {
  role: "user" | "assistant"
  content: string
  citations?: string[]
  confidence?: number
  error?: boolean
  retryQuestion?: string
}

type WorkspaceTarget = { id: string; target_key: string; target_snapshot: TargetResult }

async function readApiResponse(response: Response): Promise<any> {
  const contentType = response.headers.get("content-type") || ""
  if (!contentType.includes("application/json")) {
    const preview = (await response.text().catch(() => "")).slice(0, 120)
    throw new Error(response.ok ? "The server returned an invalid non-JSON response." : `The server returned an invalid response (${response.status}).${preview ? " Retry the request." : ""}`)
  }
  return await response.json().catch(() => { throw new Error("The server returned malformed JSON. Please retry the request.") }) as Record<string, any>
}

function chatStorageKey(report: Report) {
  const value = `${report.report_version || "report"}:${report.query.question}`
  let hash = 5381
  for (let index = 0; index < value.length; index += 1) hash = ((hash * 33) ^ value.charCodeAt(index)) >>> 0
  return `qsarify:target-intelligence:chat:${hash.toString(16)}`
}

function TypingAnswer({ content }: { content: string }) {
  const [visibleCharacters, setVisibleCharacters] = useState(0)

  useEffect(() => {
    if (visibleCharacters >= content.length) return
    const timer = window.setTimeout(() => setVisibleCharacters((current) => Math.min(current + 2, content.length)), 12)
    return () => window.clearTimeout(timer)
  }, [content, visibleCharacters])

  const isTyping = visibleCharacters < content.length
  return (
    <p className="whitespace-pre-wrap leading-6">
      {content.slice(0, visibleCharacters)}
      {isTyping && <span aria-hidden="true" className="ml-0.5 text-violet-300 motion-safe:animate-pulse motion-reduce:animate-none">▌</span>}
    </p>
  )
}

const scoreLabels = [
  ["biological_relevance", "Biological relevance"],
  ["evidence_quality", "Evidence quality"],
  ["qsar_readiness", "QSAR readiness"],
] as const

export default function TargetIntelligencePage() {
  const [capabilities, setCapabilities] = useState<CapabilityState | null>(null)
  const [question, setQuestion] = useState("")
  const [referenceInput, setReferenceInput] = useState("")
  const [targetFilter, setTargetFilter] = useState("")
  const [confidenceFilter, setConfidenceFilter] = useState("all")
  const [targetPage, setTargetPage] = useState(0)
  const [handoffTarget, setHandoffTarget] = useState<TargetResult | null>(null)
  const [handoffBusy, setHandoffBusy] = useState(false)
  const [handoffError, setHandoffError] = useState<string | null>(null)
  const [report, setReport] = useState<Report | null>(null)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [savedReportId, setSavedReportId] = useState<string | null>(null)
  const [savedLocally, setSavedLocally] = useState(false)
  const [studyWorkspaceId, setStudyWorkspaceId] = useState<string | null>(null)
  const [studyChoices, setStudyChoices] = useState<StudyChoice[]>([])
  const [studyTargets, setStudyTargets] = useState<WorkspaceTarget[]>([])
  const [studyBusyKey, setStudyBusyKey] = useState<string | null>(null)
  const [studyDialogTarget, setStudyDialogTarget] = useState<TargetResult | null>(null)
  const [studyDialogError, setStudyDialogError] = useState<string | null>(null)
  const [studyDialogCrossRun, setStudyDialogCrossRun] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [uploadIds, setUploadIds] = useState<string[]>([])
  const [uploadStatus, setUploadStatus] = useState<string | null>(null)
  const [progressStage, setProgressStage] = useState<string | null>(null)
  const [intentGuidance, setIntentGuidance] = useState<QueryIntent | null>(null)
  const [chatInput, setChatInput] = useState("")
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([])
  const [chatting, setChatting] = useState(false)
  const [chatThinkingStage, setChatThinkingStage] = useState("Reading the cited evidence")
  const [chatDockOpen, setChatDockOpen] = useState(false)
  const [copiedMessageIndex, setCopiedMessageIndex] = useState<number | null>(null)
  const chatScrollRef = useRef<HTMLDivElement | null>(null)
  const chatInputRef = useRef<HTMLInputElement | null>(null)
  const { user } = useAuth()
  const userId = user?.id
  const router = useRouter()
  const refreshStudyWorkspace = useCallback(async () => {
    const response = await fetch("/api/target-intelligence/workspaces", { cache: "no-store" })
    const payload = await readApiResponse(response)
    if (!response.ok) throw new Error(payload.error || "Unable to load QSAR Study Workspace")
    setStudyWorkspaceId(payload.workspace?.id || null)
    setStudyChoices(payload.workspaces || (payload.workspace ? [payload.workspace] : []))
    setStudyTargets(payload.targets || [])
  }, [])
  const featureDisabled = capabilities !== null && !capabilities.enabled
  const chatDocked = capabilities?.chat_layout === "docked"
  const visibleTargets = report?.targets.filter((target) => {
    const query = targetFilter.trim().toLowerCase()
    const matchesQuery = !query || [target.canonical_name, target.identifiers.uniprot || "", target.identifiers.chembl_target || "", ...target.gene_symbols].join(" ").toLowerCase().includes(query)
    const matchesConfidence = confidenceFilter === "all" || target.scores.confidence === confidenceFilter
    return matchesQuery && matchesConfidence
  }) || []
  const targetsPerPage = 4
  const targetPageCount = Math.max(1, Math.ceil(visibleTargets.length / targetsPerPage))
  const pagedTargets = visibleTargets.slice(targetPage * targetsPerPage, (targetPage + 1) * targetsPerPage)

  useEffect(() => {
    const exampleQuestion = new URLSearchParams(window.location.search).get("question")
    if (exampleQuestion) setQuestion(exampleQuestion)
  }, [])

  useEffect(() => {
    if (!running) {
      setProgressStage(null)
      return
    }
    const stages = [
      "Preparing the research question",
      "Retrieving literature from live sources",
      "Normalizing human protein candidates",
      "Checking ChEMBL target and activity availability",
      "Running structured evidence extraction",
      "Validating citations and assembling the report",
    ]
    let index = 0
    setProgressStage(stages[0])
    const timer = window.setInterval(() => {
      index = Math.min(index + 1, stages.length - 1)
      setProgressStage(stages[index])
    }, 4500)
    return () => window.clearInterval(timer)
  }, [running])

  useEffect(() => {
    const controller = new AbortController()
    fetch("/api/target-intelligence/capabilities", { signal: controller.signal })
      .then(readApiResponse)
      .then(setCapabilities)
      .catch((reason) => {
        if (reason?.name !== "AbortError") setError("Target Intelligence capabilities could not be loaded.")
      })
    return () => controller.abort()
  }, [])

  useEffect(() => {
    if (!userId) {
      setStudyWorkspaceId(null)
      setStudyChoices([])
      setStudyTargets([])
      return
    }
    void refreshStudyWorkspace()
      .catch((reason) => setError(reason instanceof Error ? reason.message : "Unable to load QSAR Study Workspace"))
  }, [refreshStudyWorkspace, userId])

  useEffect(() => {
    if (!chatting) {
      setChatThinkingStage("Reading the cited evidence")
      return
    }
    const stages = ["Reading the cited evidence", "Comparing target scores", "Checking source support", "Writing a cited answer"]
    let index = 0
    const timer = window.setInterval(() => {
      index = (index + 1) % stages.length
      setChatThinkingStage(stages[index])
    }, 1400)
    return () => window.clearInterval(timer)
  }, [chatting])

  useEffect(() => {
    const container = chatScrollRef.current
    if (!container) return
    container.scrollTo({ top: container.scrollHeight, behavior: "smooth" })
  }, [chatMessages.length, chatting])

  useEffect(() => {
    if (!report) return
    const localKey = chatStorageKey(report)
    const localMessages = (() => {
      try {
        const raw = window.localStorage.getItem(localKey)
        const parsed = raw ? JSON.parse(raw) : []
        return Array.isArray(parsed) ? parsed : []
      } catch {
        return []
      }
    })()
    if (!savedReportId || !user) {
      setChatMessages(localMessages)
      return
    }
    fetch(`/api/target-intelligence/reports/${savedReportId}/messages`)
      .then(async (response) => {
        if (!response.ok) throw new Error("Unable to load report chat")
        return readApiResponse(response)
      })
      .then(async (payload) => {
        const remoteMessages = Array.isArray(payload.messages) ? payload.messages : []
        if (remoteMessages.length > 0) {
          setChatMessages(remoteMessages)
          return
        }
        setChatMessages(localMessages)
        if (localMessages.length > 0) {
          await Promise.all(localMessages.map((message: ChatMessage) => persistServerChatMessage(savedReportId, message)))
          window.localStorage.removeItem(localKey)
        }
      })
      .catch(() => setChatMessages(localMessages))
  }, [report, savedReportId, user])

  function persistServerChatMessage(reportId: string, message: ChatMessage) {
    return fetch(`/api/target-intelligence/reports/${reportId}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(message),
    })
  }

  function appendChatMessage(message: ChatMessage) {
    setChatMessages((current) => {
      const next = [...current, message]
      if (!user || !savedReportId) {
        try {
          if (report) window.localStorage.setItem(chatStorageKey(report), JSON.stringify(next))
        } catch {
          // Local chat persistence is best-effort when browser storage is unavailable.
        }
      }
      return next
    })
    if (user && savedReportId) void persistServerChatMessage(savedReportId, message)
  }

  function chooseChatSuggestion(suggestion: string) {
    setChatInput(suggestion)
    window.setTimeout(() => chatInputRef.current?.focus(), 0)
  }

  async function copyChatAnswer(content: string, index: number) {
    try {
      await navigator.clipboard.writeText(content)
      setCopiedMessageIndex(index)
      window.setTimeout(() => setCopiedMessageIndex((current) => current === index ? null : current), 1600)
    } catch {
      setError("Unable to copy the assistant response")
    }
  }

  function retryChat(question: string) {
    setChatInput(question)
    window.setTimeout(() => chatInputRef.current?.focus(), 0)
  }

  async function clearChat() {
    if (user && savedReportId) {
      const response = await fetch(`/api/target-intelligence/reports/${savedReportId}/messages`, { method: "DELETE" })
      if (!response.ok) {
        setError("Unable to delete report chat")
        return
      }
    }
    if (report) window.localStorage.removeItem(chatStorageKey(report))
    setChatMessages([])
  }

  async function confirmHandoff() {
    if (!handoffTarget || !savedReportId || !user) return
    setHandoffBusy(true)
    setHandoffError(null)
    try {
      const response = await fetch("/api/target-intelligence/handoffs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          report_id: savedReportId,
          target_name: handoffTarget.canonical_name,
          uniprot_accession: handoffTarget.identifiers.uniprot,
          chembl_target_id: handoffTarget.identifiers.chembl_target,
          source_ids: handoffTarget.evidence.slice(0, 5),
        }),
      })
      const payload = await readApiResponse(response)
      if (!response.ok) throw new Error(payload.error || "Unable to create handoff")
      const handoff = payload.handoff
      const params = new URLSearchParams({
        handoff_id: handoff.id,
        uniprot_id: handoff.uniprot_accession,
        target_name: handoff.target_name,
        chembl_target_id: handoff.chembl_target_id || "",
        source_ids: (handoff.source_ids || []).join(","),
        activity_type: handoff.recommended_filters?.activity_type || "IC50",
        threshold_nm: String(handoff.recommended_filters?.threshold_nm || 10000),
      })
      router.push(`/DataCollection?${params.toString()}`)
    } catch (reason) {
      setHandoffError(reason instanceof Error ? reason.message : "Unable to create handoff")
    } finally {
      setHandoffBusy(false)
    }
  }

  async function runSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    setReport(null)
    setSavedReportId(null)
    setSavedLocally(false)
    setIntentGuidance(null)
    setChatMessages([])
    setTargetFilter("")
    setConfidenceFilter("all")
    setTargetPage(0)
    setProgressStage("Preparing the research question")
    setRunning(true)
    try {
      const referenceInputs = referenceInput.trim() ? [referenceInput.trim()] : []
      const directSearch = !user && capabilities?.access_mode === "public"
      if (directSearch) {
        setProgressStage("Retrieving literature from live sources")
      const response = await fetch("/api/target-intelligence/search", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ question, max_targets: 10, source_limit: 10, upload_ids: uploadIds, reference_inputs: referenceInputs }),
        })
        const payload = await readApiResponse(response)
        if (!response.ok) throw new Error(payload.error || "Target Intelligence search failed")
        if (payload.query_intent && payload.query_intent.status !== "SUPPORTED") {
          setIntentGuidance(payload.query_intent)
          return
        }
        setReport(payload)
        return
      }

      const createRunResponse = await fetch("/api/target-intelligence/runs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question, upload_ids: uploadIds, reference_inputs: referenceInputs }),
      })
      const runPayload = await readApiResponse(createRunResponse)
      if (!createRunResponse.ok) throw new Error(runPayload.error || "Unable to create research run")
      setProgressStage("Retrieving literature from live sources")
      const response = await fetch(`/api/target-intelligence/runs/${runPayload.run.id}/execute`, { method: "POST" })
      const payload = await readApiResponse(response)
      if (!response.ok) throw new Error(payload.error || "Target Intelligence search failed")
      if (payload.query_intent && payload.query_intent.status !== "SUPPORTED") {
        setIntentGuidance(payload.query_intent)
        return
      }
      setReport(payload.report.report)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Target Intelligence search failed")
    } finally {
      setRunning(false)
    }
  }

  function retrySourceRetrieval() {
    void runSearch({ preventDefault: () => undefined } as FormEvent<HTMLFormElement>)
  }

  async function uploadLiterature(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ""
    if (!file) return
    if (!user) {
      setUploadStatus("Sign in to attach private literature. DOI, PMID, URL, or pasted text can be used without uploading a private file.")
      return
    }
    setUploading(true)
    setUploadStatus(null)
    try {
      const formData = new FormData()
      formData.append("file", file)
      const response = await fetch("/api/target-intelligence/uploads", { method: "POST", body: formData })
      const payload = await readApiResponse(response)
      if (!response.ok) throw new Error(payload.error || "Unable to upload literature")
      setUploadIds((current) => [...current, payload.upload.id])
      setUploadStatus(`${file.name} uploaded privately and attached to this analysis.`)
    } catch (reason) {
      setUploadStatus(reason instanceof Error ? reason.message : "Unable to upload literature")
    } finally {
      setUploading(false)
    }
  }

  async function saveReport() {
    if (!report) return
    setError(null)
    if (!user) {
      try {
        setSavedReportId(saveAnonymousReport(report))
        setSavedLocally(true)
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : "Unable to save report locally")
      }
      return
    }
    try {
      const response = await fetch("/api/target-intelligence/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ report }),
      })
      const payload = await readApiResponse(response)
      if (!response.ok) throw new Error(payload.error || "Unable to save report")
      setSavedReportId(payload.report.id)
      setSavedLocally(false)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to save report")
    }
  }

  function targetStudyKey(target: TargetResult) {
    return target.identifiers.uniprot || target.canonical_name
  }

  function isInStudyList(target: TargetResult) {
    return studyTargets.some((item) => item.target_key === targetStudyKey(target))
  }

  function openTargetStudyDialog(target: TargetResult) {
    if (!user) {
      setError("Sign in to add targets to a QSAR Study")
      return
    }
    if (!savedReportId) {
      setError("Save this report before adding a target to a QSAR Study")
      return
    }
    setStudyDialogError(null)
    setStudyDialogCrossRun(false)
    setStudyDialogTarget(target)
  }

  async function addTargetToStudyList(target: TargetResult, selectedWorkspaceId: string, crossRunDecision?: "add_to_current") {
    if (!user) {
      setStudyDialogError("Sign in to add targets to a QSAR Study")
      return
    }
    if (!savedReportId) {
      setStudyDialogError("Save this report before adding a target to a QSAR Study")
      return
    }
    if (!selectedWorkspaceId) {
      setStudyDialogError("Create or select a Study first")
      return
    }
    const key = targetStudyKey(target)
    setStudyBusyKey(key)
    setStudyDialogError(null)
    try {
      const response = await fetch(`/api/target-intelligence/workspaces/${selectedWorkspaceId}/targets`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ report_id: savedReportId, target_snapshot: target, cross_run_decision: crossRunDecision }),
      })
      const payload = await readApiResponse(response)
      if (!response.ok) {
        if (payload.code === "cross_run_decision_required") {
          setStudyDialogCrossRun(true)
          setStudyDialogError(payload.error || "Choose how to handle this target from another research run.")
          return
        }
        throw new Error(payload.error || "Unable to add target to Study")
      }
      setStudyTargets((current) => [...current.filter((item) => item.target_key !== key), payload.target])
      setStudyDialogTarget(null)
      void refreshStudyWorkspace().catch(() => undefined)
    } catch (reason) {
      setStudyDialogError(reason instanceof Error ? reason.message : "Unable to add target to Study")
    } finally {
      setStudyBusyKey(null)
    }
  }

  async function createStudyAndAddTarget(target: TargetResult, name: string) {
    if (!user || !savedReportId) return
    setStudyBusyKey(targetStudyKey(target))
    setStudyDialogError(null)
    try {
      const response = await fetch("/api/target-intelligence/workspaces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, original_question: report?.query.question || "" }),
      })
      const payload = await readApiResponse(response)
      if (!response.ok) throw new Error(payload.error || "Unable to create Study")
      setStudyChoices((current) => [{ ...payload.workspace, target_count: 0, status: payload.workspace.status || "draft" }, ...current])
      await addTargetToStudyList(target, payload.workspace.id)
    } catch (reason) {
      setStudyDialogError(reason instanceof Error ? reason.message : "Unable to create Study")
      setStudyBusyKey(null)
    }
  }

  async function askReportChat(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const question = chatInput.trim()
    if (!report || !question || chatting) return
    setChatInput("")
    setChatting(true)
    appendChatMessage({ role: "user", content: question })
    try {
      const response = await fetch("/api/target-intelligence/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question, report }),
      })
      const payload = await readApiResponse(response)
      if (!response.ok) throw new Error(payload.error || "Unable to answer report question")
      appendChatMessage({ role: "assistant", content: payload.answer, citations: payload.citations, confidence: payload.confidence })
    } catch (reason) {
      appendChatMessage({ role: "assistant", content: reason instanceof Error ? reason.message : "Report chat is unavailable.", error: true, retryQuestion: question })
    } finally {
      setChatting(false)
    }
  }

  function renderChatPanel(docked: boolean) {
    if (!report) return null
    return (
      <>
        {(!docked || chatDockOpen) && <section className={docked ? "fixed bottom-2 left-2 right-2 z-50 flex max-h-[calc(100vh-6rem)] flex-col overflow-y-auto rounded-3xl border border-violet-400/40 bg-stone-950/95 p-4 shadow-2xl backdrop-blur-xl lg:bottom-4 lg:left-auto lg:right-4 lg:w-[420px] sm:p-5" : "rounded-3xl border border-violet-400/30 bg-stone-900/90 p-5 shadow-xl backdrop-blur-sm sm:p-6"} aria-label="Report chat">
          <div className="flex flex-col gap-4 border-b border-stone-800/80 pb-5 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-violet-400/25 bg-violet-500/10 text-violet-300"><MessageCircle className="h-5 w-5" /></span>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-semibold text-white">Ask about this report</h2>
                  <span className="rounded-full border border-violet-400/25 bg-violet-500/10 px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-violet-200">Report-grounded</span>
                </div>
                <p className="mt-1 text-sm text-stone-300">Ask about ranking, evidence, QSAR readiness, or limitations.</p>
              </div>
            </div>
            <div className="flex items-center gap-2 self-start">
              {chatMessages.length > 0 && <button type="button" onClick={() => void clearChat()} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-stone-700 px-3 py-2 text-xs font-semibold text-stone-300 transition hover:border-rose-500/50 hover:bg-rose-500/10 hover:text-rose-100" aria-label="Delete chat history"><Trash2 className="h-3.5 w-3.5" />Delete chat</button>}
              {docked && <button type="button" onClick={() => setChatDockOpen(false)} className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-stone-700 text-stone-400 transition hover:border-violet-400/60 hover:bg-violet-500/10 hover:text-white" aria-label="Close docked report chat"><X className="h-4 w-4" /></button>}
            </div>
          </div>
          <div className="mt-5">
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-stone-500">Suggested questions</p>
            <div className="flex flex-wrap gap-2">
              {["Why was the top target ranked first?", "Which target is most QSAR-ready?", "Show contradictory evidence."].map((suggestion) => (
                <button key={suggestion} type="button" onClick={() => chooseChatSuggestion(suggestion)} className="min-h-10 rounded-xl border border-stone-700/90 bg-stone-950/35 px-3 py-2 text-xs font-medium text-stone-300 transition hover:border-violet-400/50 hover:bg-violet-500/10 hover:text-white">{suggestion}</button>
              ))}
            </div>
          </div>
          <div ref={chatScrollRef} className="mt-5 max-h-[30rem] min-h-32 space-y-3 overflow-y-auto overscroll-contain rounded-2xl border border-stone-800/80 bg-stone-950/65 p-3 sm:p-4" aria-live="polite">
            {chatMessages.length === 0 ? (
              <div className="flex min-h-28 flex-col items-center justify-center rounded-xl border border-dashed border-stone-800 px-6 text-center">
                <MessageCircle className="h-5 w-5 text-violet-300/80" />
                <p className="mt-2 text-sm font-medium text-stone-300">Your report conversation starts here</p>
                <p className="mt-1 max-w-md text-xs leading-5 text-stone-500">The assistant will use only this report and its cited evidence.</p>
              </div>
            ) : (
              <>
                {chatMessages.map((message, index) => (
                  <div key={`${message.role}-${index}`} className={message.role === "user" ? "ml-0 rounded-2xl border border-rose-400/20 bg-rose-500/10 p-4 text-sm text-stone-200 sm:ml-10" : "mr-0 rounded-2xl border border-violet-400/20 bg-violet-500/10 p-4 text-sm text-stone-200 sm:mr-10"}>
                    <div className="mb-2 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                      {message.role === "user" ? <UserRound className="h-3.5 w-3.5 text-rose-300" /> : <Sparkles className="h-3.5 w-3.5 text-violet-300" />}
                      <span>{message.role === "user" ? "You" : "QSARify assistant"}</span>
                    </div>
                    {message.role === "assistant" ? <TypingAnswer content={message.content} /> : <p className="whitespace-pre-wrap leading-6">{message.content}</p>}
                    <div className="mt-3 flex flex-wrap items-center gap-3">
                      {message.confidence !== undefined && <span className="inline-flex items-center gap-1.5 text-xs text-violet-200"><CheckCircle2 className="h-3.5 w-3.5" /> Evidence confidence: {Math.round(message.confidence * 100)}%</span>}
                      {message.role === "assistant" && !message.error && <button type="button" onClick={() => void copyChatAnswer(message.content, index)} className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-stone-700 px-2.5 py-1.5 text-xs text-stone-300 transition hover:border-violet-400/50 hover:text-white" aria-label="Copy assistant answer">{copiedMessageIndex === index ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />}{copiedMessageIndex === index ? "Copied" : "Copy"}</button>}
                      {message.error && message.retryQuestion && <button type="button" onClick={() => retryChat(message.retryQuestion || "")} className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-rose-400/30 px-2.5 py-1.5 text-xs text-rose-200 transition hover:bg-rose-500/10 hover:text-white"><RotateCcw className="h-3.5 w-3.5" />Try again</button>}
                    </div>
                    {message.citations && message.citations.length > 0 && <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-stone-400"><BookOpen className="h-3.5 w-3.5 text-violet-300" /><span className="text-stone-500">Sources</span>{message.citations.map((citation) => { const source = report.provenance.sources.find((item) => item.stable_id === citation); return source?.url ? <a key={citation} href={source.url} target="_blank" rel="noreferrer" className="rounded-md border border-stone-700 px-2 py-1 text-violet-200 transition hover:border-violet-400/60 hover:text-white">{citation}</a> : <span key={citation} className="rounded-md border border-stone-700 px-2 py-1">{citation}</span> })}</div>}
                  </div>
                ))}
                {chatting && (
                  <div className="mr-0 rounded-2xl border border-violet-400/20 bg-violet-500/10 p-4 text-sm text-stone-300 sm:mr-10" role="status" aria-live="polite">
                    <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-wider text-stone-400"><Sparkles className="h-3.5 w-3.5 text-violet-300 motion-safe:animate-pulse motion-reduce:animate-none" /><span>QSARify assistant is thinking</span></div>
                    <div className="mt-2 flex items-center gap-2"><span>{chatThinkingStage}</span><span className="flex gap-1" aria-hidden="true"><span className="h-1.5 w-1.5 rounded-full bg-violet-300 motion-safe:animate-pulse motion-reduce:animate-none" /><span className="h-1.5 w-1.5 rounded-full bg-violet-300 [animation-delay:150ms] motion-safe:animate-pulse motion-reduce:animate-none" /><span className="h-1.5 w-1.5 rounded-full bg-violet-300 [animation-delay:300ms] motion-safe:animate-pulse motion-reduce:animate-none" /></span></div>
                  </div>
                )}
              </>
            )}
          </div>
          <form onSubmit={askReportChat} className="mt-4 flex flex-col gap-2 sm:flex-row">
            <label htmlFor="report-chat-input" className="sr-only">Ask about this report</label>
            <input ref={chatInputRef} id="report-chat-input" value={chatInput} onChange={(event) => setChatInput(event.target.value)} disabled={chatting} placeholder="Ask why a target was ranked or compare evidence…" autoComplete="off" className="min-h-11 min-w-0 flex-1 rounded-xl border border-stone-700/80 bg-stone-950/85 px-4 py-3 text-sm text-stone-100 outline-none placeholder:text-stone-500 focus:border-violet-400/70 focus:ring-2 focus:ring-violet-500/20" />
            <button type="submit" disabled={chatting || !chatInput.trim()} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-violet-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-50"><Send className="h-4 w-4" />Ask</button>
          </form>
        </section>}
        {docked && !chatDockOpen && <button type="button" onClick={() => setChatDockOpen(true)} className="fixed bottom-6 right-6 z-50 inline-flex min-h-12 items-center gap-3 rounded-2xl border border-violet-400/40 bg-violet-600 px-4 py-3 text-sm font-semibold text-white shadow-2xl transition hover:bg-violet-500" aria-label="Open docked report chat"><MessageCircle className="h-5 w-5" /><span>Ask about this report</span><span className="rounded-full bg-white/15 px-2 py-0.5 text-[10px] uppercase tracking-wider text-violet-100">Chat</span></button>}
      </>
    )
  }

  return (
    <main className="relative min-h-screen px-4 py-10 sm:px-6 lg:px-8">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-stone-950/25" />
      <div className="relative z-10 mx-auto max-w-6xl space-y-8">
        <header className="space-y-4">
          <div className="inline-flex items-center gap-2 rounded-full border border-rose-500/20 bg-rose-500/10 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-rose-300">
            <Target className="h-3.5 w-3.5" /> Target Intelligence
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-white sm:text-5xl">From literature to modelable targets.</h1>
          <p className="max-w-3xl text-base leading-7 text-stone-300">
            Retrieve human protein targets from live biomedical and chemical sources, then inspect biological evidence and QSAR readiness separately.
          </p>
          <p className="text-xs text-stone-400">Research support only. This deterministic retrieval slice does not provide medical advice or OECD validation.</p>
        </header>

        {capabilities?.configuration_pending && (
          <div className="flex items-start gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>Target Intelligence is not enabled or its Supabase settings migration is pending.</span>
          </div>
        )}

        <form onSubmit={runSearch} aria-busy={running} className="rounded-3xl border border-stone-700/80 bg-stone-950/90 p-5 shadow-2xl backdrop-blur-xl sm:p-8">
          <label htmlFor="target-question" className="mb-3 block text-sm font-semibold text-white">Research question</label>
          <textarea
            id="target-question"
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            required
            minLength={3}
            maxLength={10000}
            rows={4}
            placeholder="Example: Which human protein targets are most relevant to Alzheimer's disease and suitable for QSAR screening?"
            className="w-full resize-y rounded-2xl border border-stone-700/80 bg-stone-900/95 px-4 py-3 text-sm leading-6 text-stone-100 outline-none transition placeholder:text-stone-500 focus:border-rose-400/70 focus:ring-2 focus:ring-rose-500/25"
          />
          <div className="mt-4 grid gap-4 md:grid-cols-2 md:items-stretch">
          <details className="group min-h-[108px] rounded-2xl border border-stone-700/80 bg-stone-900/80 p-4 transition-colors hover:border-stone-600/90">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 outline-none marker:hidden focus-visible:ring-2 focus-visible:ring-rose-500/60 [&::-webkit-details-marker]:hidden">
              <span className="flex items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-rose-500/20 bg-rose-500/10 text-rose-300"><FileText className="h-4 w-4" /></span>
                <span>
                  <span className="block text-sm font-semibold text-stone-100">Add supporting evidence</span>
                  <span className="mt-1 block text-xs text-stone-400">DOI, PMID, publisher URL, or pasted text</span>
                </span>
              </span>
              <ChevronDown className="h-4 w-4 shrink-0 text-stone-500 transition-transform group-open:rotate-180" aria-hidden="true" />
            </summary>
            <label htmlFor="reference-input" className="sr-only">Add a DOI, PMID, publisher URL, or pasted evidence</label>
            <textarea
              id="reference-input"
              value={referenceInput}
              onChange={(event) => setReferenceInput(event.target.value)}
              maxLength={25000}
              rows={2}
              placeholder="Example: PMID: 12345678, https://doi.org/10...., or bounded pasted text"
              className="w-full resize-y rounded-xl border border-stone-700/70 bg-stone-900/70 px-3 py-2 text-sm leading-6 text-white outline-none transition focus:border-rose-500/60 focus:ring-2 focus:ring-rose-500/20"
            />
            <p className="mt-2 text-xs text-stone-500">DOI/PMID metadata is retrieved from Crossref/PubMed. Publisher URLs are recorded as provenance and are not fetched automatically.</p>
          </details>
          <div className="flex min-h-[108px] flex-col gap-3 rounded-2xl border border-stone-700/80 bg-stone-900/80 p-4 transition-colors hover:border-stone-600/90 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-violet-400/20 bg-violet-500/10 text-violet-300"><LockKeyhole className="h-4 w-4" /></span>
              <div>
                <p className="text-sm font-semibold text-stone-100">Add private literature</p>
                <p className="mt-1 text-xs text-stone-400">PDF, plain text, or Markdown · max 20 MB</p>
              </div>
            </div>
            <label className="inline-flex cursor-pointer items-center justify-center rounded-xl border border-stone-700 px-3 py-2 text-xs font-semibold text-stone-300 hover:border-rose-500/40 hover:text-white">
              {uploading ? "Uploading…" : user ? "Choose file" : "Sign in to upload"}
              <input type="file" accept="application/pdf,text/plain,text/markdown" onChange={uploadLiterature} disabled={uploading || !user} className="sr-only" />
            </label>
          </div>
          </div>
          {uploadStatus && <p className="mt-2 text-xs text-stone-400">{uploadStatus}</p>}
          <div className="mt-6 flex flex-col gap-4 border-t border-stone-800/80 pt-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
              <p className="max-w-xl text-xs leading-5 text-stone-400"><span className="font-semibold text-stone-200">Live sources</span> · Europe PMC, PubMed, UniProt, ChEMBL, OpenAlex, and Crossref.</p>
              {report && <span className="inline-flex w-fit items-center gap-2 rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-3 py-2 text-emerald-100" role="status" aria-live="polite">
                <span className="flex h-7 min-w-7 items-center justify-center rounded-lg bg-emerald-400/15 px-1.5 text-sm font-bold tabular-nums text-emerald-200">{report.provenance.sources.length}</span>
                <span><span className="block text-[10px] font-semibold uppercase tracking-wider text-emerald-300/70">Retrieved</span><span className="block text-xs font-semibold leading-4">source records</span></span>
              </span>}
            </div>
            <div className="flex flex-wrap items-center gap-2 sm:justify-end">
              {report && <span className="inline-flex items-center gap-1.5 text-xs text-stone-400"><Clock3 className="h-3.5 w-3.5 text-stone-500" />{new Date(report.query.retrieved_at).toLocaleString()}</span>}
              {report && (savedReportId ? (
                <span className="text-xs font-semibold text-emerald-300">{savedLocally ? "Saved in this browser" : "Saved report"}</span>
              ) : (
                <button type="button" onClick={saveReport} className="inline-flex min-h-11 items-center justify-center rounded-xl border border-emerald-400/35 bg-emerald-500/5 px-5 py-3 text-sm font-semibold text-emerald-200 transition hover:border-emerald-300/60 hover:bg-emerald-500/10">Save report</button>
              ))}
              <button
                type="submit"
                disabled={running || question.trim().length < 3 || featureDisabled}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-rose-600 to-red-500 px-5 py-3 text-sm font-semibold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                {featureDisabled ? "Feature disabled" : running ? "Retrieving evidence…" : "Find targets"}
              </button>
            </div>
          </div>
          {running && (
            <div className="mt-4 flex items-center gap-3 rounded-xl border border-rose-500/20 bg-rose-500/5 px-4 py-3" role="status" aria-live="polite">
              <Loader2 className="h-4 w-4 shrink-0 animate-spin text-rose-300" />
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-rose-300">Current activity</p>
                <p className="truncate text-sm text-stone-300">{progressStage || "Working"}<span className="animate-pulse">…</span></p>
              </div>
            </div>
          )}
        </form>

        {error && <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200">{error}</div>}

        {intentGuidance && (
          <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-5 text-amber-100" role="status" aria-live="polite">
            <p className="font-semibold">{intentGuidance.message}</p>
            {intentGuidance.clarifying_questions.length > 0 && (
              <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-amber-200">
                {intentGuidance.clarifying_questions.map((question) => <li key={question}>{question}</li>)}
              </ul>
            )}
          </div>
        )}

        {report && (
          <section className={`space-y-5 rounded-[2rem] border border-stone-700/70 bg-stone-950/85 p-4 shadow-2xl sm:p-6 ${chatDocked ? "" : "backdrop-blur-xl"}`} aria-live="polite">
            {report.provenance.source_errors.length > 0 && (
              <div className="rounded-2xl border border-amber-500/25 bg-amber-500/10 p-4 text-sm text-amber-100" role="status" aria-live="polite">
                <div className="flex items-center gap-2 font-semibold"><AlertTriangle className="h-4 w-4 text-amber-300" />Partial source retrieval</div>
                <p className="mt-1 text-xs text-amber-200/80">Some requested sources were unavailable or rejected. Scores and evidence should be interpreted with this limitation.</p>
                <ul className="mt-2 space-y-1 text-xs text-amber-200/90">
                  {report.provenance.source_errors.slice(0, 4).map((item, index) => <li key={`${item.source_type}-${index}`}>{item.source_type}: {item.error}</li>)}
                </ul>
                <button type="button" onClick={retrySourceRetrieval} disabled={running} className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-xl border border-amber-300/30 px-3 py-2 text-xs font-semibold text-amber-100 hover:bg-amber-500/10 disabled:opacity-50"><RotateCcw className="h-3.5 w-3.5" />Retry unavailable sources</button>
              </div>
            )}
            {handoffTarget && (
              <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-5" role="dialog" aria-label="Confirm Data Collection handoff" aria-modal="false">
                <p className="text-xs font-semibold uppercase tracking-wider text-rose-300">Confirm Data Collection handoff</p>
                <h2 className="mt-1 text-lg font-semibold text-white">{handoffTarget.canonical_name}</h2>
                <p className="mt-2 text-sm text-stone-300">This creates a traceable prefilled handoff only. It will not download data, train a model, or publish results.</p>
                <p className="mt-2 text-xs text-stone-400">UniProt: {handoffTarget.identifiers.uniprot} · ChEMBL: {handoffTarget.identifiers.chembl_target || "unresolved"}</p>
                {handoffError && <p className="mt-3 text-sm text-red-200">{handoffError}</p>}
                <div className="mt-4 flex flex-wrap gap-2">
                  <button type="button" onClick={() => setHandoffTarget(null)} disabled={handoffBusy} className="rounded-lg border border-stone-700 px-3 py-2 text-xs font-semibold text-stone-300 hover:border-stone-500 hover:text-white">Cancel</button>
                  <button type="button" onClick={() => void confirmHandoff()} disabled={handoffBusy} className="rounded-lg bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50">{handoffBusy ? "Creating handoff…" : "Confirm and open Data Collection"}</button>
                </div>
              </div>
            )}
            {false && (!chatDocked || chatDockOpen) && <section className={chatDocked ? "fixed bottom-2 left-2 right-2 z-50 flex max-h-[calc(100vh-6rem)] flex-col overflow-y-auto rounded-3xl border border-violet-400/40 bg-stone-950/95 p-4 shadow-2xl backdrop-blur-xl lg:bottom-4 lg:left-auto lg:right-4 lg:w-[420px] sm:p-5" : "rounded-3xl border border-violet-400/30 bg-stone-900/90 p-5 shadow-xl backdrop-blur-sm sm:p-6"} aria-label="Report chat">
              <div className="flex flex-col gap-4 border-b border-stone-800/80 pb-5 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex items-start gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-violet-400/25 bg-violet-500/10 text-violet-300"><MessageCircle className="h-5 w-5" /></span>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-semibold text-white">Ask about this report</h2>
                      <span className="rounded-full border border-violet-400/25 bg-violet-500/10 px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-violet-200">Report-grounded</span>
                    </div>
                    <p className="mt-1 text-sm text-stone-300">Ask about ranking, evidence, QSAR readiness, or limitations.</p>
                  </div>
                </div>
                <div className="flex items-center gap-2 self-start">
                  {chatMessages.length > 0 && <button type="button" onClick={() => void clearChat()} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-stone-700 px-3 py-2 text-xs font-semibold text-stone-300 transition hover:border-rose-500/50 hover:bg-rose-500/10 hover:text-rose-100" aria-label="Delete chat history"><Trash2 className="h-3.5 w-3.5" />Delete chat</button>}
                  {chatDocked && <button type="button" onClick={() => setChatDockOpen(false)} className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-stone-700 text-stone-400 transition hover:border-violet-400/60 hover:bg-violet-500/10 hover:text-white" aria-label="Close docked report chat"><X className="h-4 w-4" /></button>}
                </div>
              </div>
              <div className="mt-5">
                <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-stone-500">Suggested questions</p>
                <div className="flex flex-wrap gap-2">
                {["Why was the top target ranked first?", "Which target is most QSAR-ready?", "Show contradictory evidence."].map((suggestion) => (
                  <button key={suggestion} type="button" onClick={() => chooseChatSuggestion(suggestion)} className="min-h-10 rounded-xl border border-stone-700/90 bg-stone-950/35 px-3 py-2 text-xs font-medium text-stone-300 transition hover:border-violet-400/50 hover:bg-violet-500/10 hover:text-white">{suggestion}</button>
                ))}
                </div>
              </div>
              <div ref={chatScrollRef} className="mt-5 max-h-[30rem] min-h-32 space-y-3 overflow-y-auto overscroll-contain rounded-2xl border border-stone-800/80 bg-stone-950/65 p-3 sm:p-4" aria-live="polite">
                {chatMessages.length === 0 ? (
                  <div className="flex min-h-28 flex-col items-center justify-center rounded-xl border border-dashed border-stone-800 px-6 text-center">
                    <MessageCircle className="h-5 w-5 text-violet-300/80" />
                    <p className="mt-2 text-sm font-medium text-stone-300">Your report conversation starts here</p>
                    <p className="mt-1 max-w-md text-xs leading-5 text-stone-500">The assistant will use only this report and its cited evidence.</p>
                  </div>
                ) : (
                  <>
                  {chatMessages.map((message, index) => (
                    <div key={`${message.role}-${index}`} className={message.role === "user" ? "ml-0 rounded-2xl border border-rose-400/20 bg-rose-500/10 p-4 text-sm text-stone-200 sm:ml-10" : "mr-0 rounded-2xl border border-violet-400/20 bg-violet-500/10 p-4 text-sm text-stone-200 sm:mr-10"}>
                      <div className="mb-2 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                        {message.role === "user" ? <UserRound className="h-3.5 w-3.5 text-rose-300" /> : <Sparkles className="h-3.5 w-3.5 text-violet-300" />}
                        <span>{message.role === "user" ? "You" : "QSARify assistant"}</span>
                      </div>
                      {message.role === "assistant" ? <TypingAnswer content={message.content} /> : <p className="whitespace-pre-wrap leading-6">{message.content}</p>}
                      <div className="mt-3 flex flex-wrap items-center gap-3">
                        {message.confidence !== undefined && <span className="inline-flex items-center gap-1.5 text-xs text-violet-200"><CheckCircle2 className="h-3.5 w-3.5" /> Evidence confidence: {Math.round(message.confidence * 100)}%</span>}
                        {message.role === "assistant" && !message.error && <button type="button" onClick={() => void copyChatAnswer(message.content, index)} className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-stone-700 px-2.5 py-1.5 text-xs text-stone-300 transition hover:border-violet-400/50 hover:text-white" aria-label="Copy assistant answer">{copiedMessageIndex === index ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />}{copiedMessageIndex === index ? "Copied" : "Copy"}</button>}
                        {message.error && message.retryQuestion && <button type="button" onClick={() => retryChat(message.retryQuestion || "")} className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-rose-400/30 px-2.5 py-1.5 text-xs text-rose-200 transition hover:bg-rose-500/10 hover:text-white"><RotateCcw className="h-3.5 w-3.5" />Try again</button>}
                      </div>
                      {message.citations && message.citations.length > 0 && <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-stone-400"><BookOpen className="h-3.5 w-3.5 text-violet-300" /><span className="text-stone-500">Sources</span>{message.citations.map((citation) => { const source = report?.provenance.sources.find((item) => item.stable_id === citation); return source?.url ? <a key={citation} href={source.url} target="_blank" rel="noreferrer" className="rounded-md border border-stone-700 px-2 py-1 text-violet-200 transition hover:border-violet-400/60 hover:text-white">{citation}</a> : <span key={citation} className="rounded-md border border-stone-700 px-2 py-1">{citation}</span> })}</div>}
                    </div>
                  ))}
                  {chatting && (
                    <div className="mr-0 rounded-2xl border border-violet-400/20 bg-violet-500/10 p-4 text-sm text-stone-300 sm:mr-10" role="status" aria-live="polite">
                      <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                        <Sparkles className="h-3.5 w-3.5 text-violet-300 motion-safe:animate-pulse motion-reduce:animate-none" />
                        <span>QSARify assistant is thinking</span>
                      </div>
                      <div className="mt-2 flex items-center gap-2">
                        <span>{chatThinkingStage}</span>
                        <span className="flex gap-1" aria-hidden="true">
                          <span className="h-1.5 w-1.5 rounded-full bg-violet-300 motion-safe:animate-pulse motion-reduce:animate-none" />
                          <span className="h-1.5 w-1.5 rounded-full bg-violet-300 [animation-delay:150ms] motion-safe:animate-pulse motion-reduce:animate-none" />
                          <span className="h-1.5 w-1.5 rounded-full bg-violet-300 [animation-delay:300ms] motion-safe:animate-pulse motion-reduce:animate-none" />
                        </span>
                      </div>
                    </div>
                  )}
                  </>
                )}
              </div>
              <form onSubmit={askReportChat} className="mt-4 flex flex-col gap-2 sm:flex-row">
                <label htmlFor="report-chat-input" className="sr-only">Ask about this report</label>
                <input ref={chatInputRef} id="report-chat-input" value={chatInput} onChange={(event) => setChatInput(event.target.value)} disabled={chatting} placeholder="Ask why a target was ranked or compare evidence…" autoComplete="off" className="min-h-11 min-w-0 flex-1 rounded-xl border border-stone-700/80 bg-stone-950/85 px-4 py-3 text-sm text-stone-100 outline-none placeholder:text-stone-500 focus:border-violet-400/70 focus:ring-2 focus:ring-violet-500/20" />
                <button type="submit" disabled={chatting || !chatInput.trim()} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-violet-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-50"><Send className="h-4 w-4" />Ask</button>
              </form>
            </section>}

            {chatDocked ? (typeof document === "undefined" ? null : createPortal(renderChatPanel(true), document.body)) : renderChatPanel(false)}

            {report.targets.length === 0 ? (
              <div className="rounded-2xl border border-stone-800 bg-stone-950/50 p-8 text-center text-stone-400">No defensible human protein target was returned for this question.</div>
            ) : (
              <>
              <div className="flex flex-col gap-3 rounded-2xl border border-stone-700/80 bg-stone-900/85 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <Search className="h-4 w-4 shrink-0 text-stone-500" />
                    <label htmlFor="target-filter" className="sr-only">Filter targets</label>
                    <input id="target-filter" value={targetFilter} onChange={(event) => { setTargetFilter(event.target.value); setTargetPage(0) }} placeholder="Filter by target, UniProt, ChEMBL, or gene" className="min-w-0 flex-1 bg-transparent text-sm text-white outline-none placeholder:text-stone-600" />
                  </div>
                  <div className="flex items-center gap-3">
                    <label htmlFor="confidence-filter" className="sr-only">Filter by confidence</label>
                    <select id="confidence-filter" value={confidenceFilter} onChange={(event) => { setConfidenceFilter(event.target.value); setTargetPage(0) }} className="rounded-lg border border-stone-700 bg-stone-900 px-3 py-2 text-xs text-stone-300 outline-none focus:border-rose-500/60">
                      <option value="all">All confidence</option>
                      <option value="high">High confidence</option>
                      <option value="medium">Medium confidence</option>
                      <option value="low">Low confidence</option>
                    </select>
                    <span className="whitespace-nowrap text-xs text-stone-500">{visibleTargets.length} of {report.targets.length}</span>
                  </div>
                </div>
                {visibleTargets.length === 0 ? (
                  <div className="rounded-2xl border border-stone-800 bg-stone-950/50 p-8 text-center text-stone-400">No targets match the current filters.</div>
                ) : (
              <div className="grid gap-5 lg:grid-cols-2">
                {pagedTargets.map((target) => {
                  const canonicalCandidate = target.normalization?.status === "canonical_candidate"
                  const extractedTarget = report.evidence_extraction?.targets.find((item) => {
                    const sameUniProt = Boolean(target.identifiers.uniprot && item.uniprot_accession === target.identifiers.uniprot)
                    const names = [item.name, ...item.aliases].map((value) => value.toLowerCase())
                    const sameName = names.includes(target.canonical_name.toLowerCase())
                    return sameUniProt || sameName
                  })
                  return (
                  <article key={`${target.rank}-${target.identifiers.uniprot}`} className="rounded-3xl border border-stone-700/80 bg-stone-900/90 p-5 shadow-xl sm:p-6">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wider text-rose-400">Rank {target.rank}</p>
                        <h2 className="mt-1 text-xl font-semibold text-white">{target.canonical_name}</h2>
                        <p className="mt-1 text-xs text-stone-400">UniProt: {target.identifiers.uniprot || "unresolved"} · ChEMBL: {target.identifiers.chembl_target || "unresolved"}</p>
                      </div>
                      <span className="rounded-full border border-stone-700 px-2.5 py-1 text-xs text-stone-400">{target.scores.confidence} confidence</span>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <span className={"rounded-full border px-2.5 py-1 text-[11px] font-semibold " + (canonicalCandidate ? "border-emerald-400/30 bg-emerald-500/10 text-emerald-200" : "border-amber-400/30 bg-amber-500/10 text-amber-200")}>
                        {canonicalCandidate ? "Canonical QSAR candidate" : "Contextual biology — review before QSAR"}
                      </span>
                      {target.normalization?.evidence_role && <span className="rounded-full border border-stone-700 px-2.5 py-1 text-[11px] text-stone-400">{target.normalization.evidence_role.replaceAll("_", " ")}</span>}
                    </div>
                    <div className="mt-5 grid grid-cols-3 gap-2">
                      {scoreLabels.map(([key, label]) => (
                        <div key={key} className="rounded-xl border border-stone-700/60 bg-stone-950/80 p-3">
                          <p className="text-[10px] leading-4 text-stone-400">{label}</p>
                          <p className="mt-1 text-lg font-semibold text-white">{target.scores[key] ?? "unavailable"}</p>
                        </div>
                      ))}
                    </div>
                    <div className="mt-4 space-y-2 text-sm text-stone-300">
                      {target.scores.explanations.composite_unavailable_reason && (
                        <p className="text-amber-200">{target.scores.explanations.composite_unavailable_reason}</p>
                      )}
                      <p>Unique supporting source IDs: <span className="text-stone-100">{target.scores.explanations.unique_source_count ?? new Set(target.evidence).size}</span></p>
                      <p>Scoring hits: <span className="text-stone-100">{target.scores.explanations.scoring_hits ?? target.scores.explanations.literature_hits}</span></p>
                      <p>ChEMBL activity records: <span className="text-stone-100">{target.scores.explanations.chembl_activity_count ?? "unavailable"}</span></p>
                    </div>
                    {target.scores.labels.length > 0 && <div className="mt-4 space-y-2">{target.scores.labels.map((label) => <p key={label} className="rounded-xl border border-amber-500/20 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">{label}</p>)}</div>}
                    {target.missing_data.length > 0 && <div className="mt-4 space-y-1 text-xs text-stone-400">{target.missing_data.map((item) => <p key={item}>Missing/limited: {item}</p>)}</div>}
                    {extractedTarget && (
                      <div className="mt-5 rounded-2xl border border-violet-500/20 bg-violet-500/5 p-4">
                        <div className="flex items-center justify-between gap-3">
                          <p className="text-xs font-semibold uppercase tracking-wider text-violet-300">Extracted evidence</p>
                          <span className="text-xs text-violet-200">{Math.round(extractedTarget.confidence * 100)}% confidence</span>
                        </div>
                        <p className="mt-2 text-sm text-stone-300">{extractedTarget.mechanism || "Mechanism not stated in the retrieved evidence."}</p>
                        <div className="mt-3 space-y-2">
                          {extractedTarget.evidence.slice(0, 4).map((item, index) => {
                            const source = report.provenance.sources.find((candidate) => candidate.stable_id === item.source_id)
                            return (
                              <div key={`${item.source_id}-${index}`} className="rounded-xl bg-stone-900/60 p-3 text-xs">
                                <div className="flex items-center justify-between gap-2 text-stone-500">
                                  <span>{item.polarity} · {item.species || "species not stated"}</span>
                                  {source?.url ? <a href={source.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-violet-300 hover:text-white"><ExternalLink className="h-3 w-3" />{item.source_id}</a> : <span>{item.source_id}</span>}
                                </div>
                                <p className="mt-1 leading-5 text-stone-300">{item.claim}</p>
                                {item.model_system && <p className="mt-1 text-stone-500">Model: {item.model_system}</p>}
                              </div>
                            )
                          })}
                        </div>
                      </div>
                    )}
                    <div className="mt-5 flex flex-wrap gap-2">
                      {user ? (
                        isInStudyList(target) ? (
                          <Link href="/TargetModelingWorkspace" className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/30 bg-emerald-500/5 px-2.5 py-1.5 text-xs font-semibold text-emerald-200 hover:border-emerald-300/60 hover:text-white">✓ Added to QSAR Study List</Link>
                        ) : savedReportId ? (
                          <button type="button" onClick={() => openTargetStudyDialog(target)} disabled={!canonicalCandidate || studyBusyKey === targetStudyKey(target)} title={canonicalCandidate ? "Add canonical target to a QSAR Study" : "Contextual candidates require review before QSAR handoff"} className="inline-flex items-center gap-1 rounded-lg border border-violet-400/35 bg-violet-500/5 px-2.5 py-1.5 text-xs font-semibold text-violet-200 hover:border-violet-300/60 hover:bg-violet-500/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-50">{studyBusyKey === targetStudyKey(target) ? "Adding…" : canonicalCandidate ? "Add to Study" : "Review before QSAR"}</button>
                        ) : (
                          <button type="button" onClick={() => void saveReport()} className="inline-flex items-center gap-1 rounded-lg border border-violet-400/35 bg-violet-500/5 px-2.5 py-1.5 text-xs font-semibold text-violet-200 hover:border-violet-300/60 hover:bg-violet-500/10 hover:text-white">Save report to add target</button>
                        )
                      ) : (
                        <Link href={`/login?next=${encodeURIComponent("/TargetModelingWorkspace")}`} className="inline-flex items-center gap-1 rounded-lg border border-violet-400/35 bg-violet-500/5 px-2.5 py-1.5 text-xs font-semibold text-violet-200 hover:border-violet-300/60 hover:bg-violet-500/10 hover:text-white">Sign in to add to Study List</Link>
                      )}
                      {target.identifiers.uniprot && canonicalCandidate && (() => {
                        const handoffPath = `/DataCollection?uniprot_id=${encodeURIComponent(target.identifiers.uniprot)}&target_name=${encodeURIComponent(target.canonical_name)}&chembl_target_id=${encodeURIComponent(target.identifiers.chembl_target || "")}&source_ids=${encodeURIComponent(target.evidence.slice(0, 5).join(","))}`
                        return user && savedReportId ? (
                          <button type="button" onClick={() => { setHandoffError(null); setHandoffTarget(target) }} className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 px-2.5 py-1.5 text-xs font-semibold text-rose-200 hover:border-rose-400/60 hover:text-white"><ArrowRight className="h-3 w-3" />Use in Data Collection</button>
                        ) : user ? (
                          <button type="button" onClick={() => void saveReport()} className="inline-flex items-center gap-1 rounded-lg border border-stone-700 px-2.5 py-1.5 text-xs font-semibold text-stone-300 hover:border-rose-500/40 hover:text-white"><ArrowRight className="h-3 w-3" />Save report to hand off</button>
                        ) : (
                          <Link href={handoffPath} className="inline-flex items-center gap-1 rounded-lg border border-stone-700 px-2.5 py-1.5 text-xs font-semibold text-stone-300 hover:border-rose-500/40 hover:text-white"><ArrowRight className="h-3 w-3" />Use in Data Collection</Link>
                        )
                      })()}
                      {target.evidence.slice(0, 5).map((sourceId) => {
                        const source = report.provenance.sources.find((item) => item.stable_id === sourceId)
                        return source?.url ? <a key={sourceId} href={source.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-stone-700 px-2.5 py-1.5 text-xs text-stone-300 hover:border-rose-500/40 hover:text-white"><ExternalLink className="h-3 w-3" />{sourceId}</a> : null
                      })}
                    </div>
                  </article>
                  )
                })}
              </div>
                )}
                {visibleTargets.length > targetsPerPage && (
                  <nav className="flex items-center justify-center gap-3" aria-label="Target result pages">
                    <button type="button" onClick={() => setTargetPage((page) => Math.max(0, page - 1))} disabled={targetPage === 0} className="rounded-lg border border-stone-700 px-3 py-2 text-xs text-stone-300 hover:border-rose-500/40 hover:text-white disabled:cursor-not-allowed disabled:opacity-40">Previous</button>
                    <span className="text-xs text-stone-500">Page {targetPage + 1} of {targetPageCount}</span>
                    <button type="button" onClick={() => setTargetPage((page) => Math.min(targetPageCount - 1, page + 1))} disabled={targetPage >= targetPageCount - 1} className="rounded-lg border border-stone-700 px-3 py-2 text-xs text-stone-300 hover:border-rose-500/40 hover:text-white disabled:cursor-not-allowed disabled:opacity-40">Next</button>
                  </nav>
                )}
              </>
            )}

            <div className="rounded-2xl border border-stone-700/70 bg-stone-900/75 p-5 text-sm text-stone-300">
              <p className="font-semibold text-white">Next workflow step</p>
              <p className="mt-1">Select targets for a QSAR Study List or carry one target’s UniProt ID, ChEMBL mapping, and provenance into Data Collection. Data collection and model training remain explicit future actions.</p>
              <div className="mt-3 flex flex-wrap gap-4">
                {user && <Link href="/TargetModelingWorkspace" className="inline-flex items-center gap-2 text-violet-300 hover:text-violet-200">Open QSAR Study List <ArrowRight className="h-4 w-4" /></Link>}
                <Link href="/DataCollection" className="inline-flex items-center gap-2 text-rose-300 hover:text-rose-200">Open Data Collection <ArrowRight className="h-4 w-4" /></Link>
              </div>
            </div>
          </section>
        )}
        <TargetStudyDialog
          open={Boolean(studyDialogTarget)}
          targetName={studyDialogTarget?.canonical_name || "Selected target"}
          studies={studyChoices}
          defaultStudyId={studyWorkspaceId}
          busy={Boolean(studyDialogTarget && studyBusyKey === targetStudyKey(studyDialogTarget))}
          error={studyDialogError}
          crossRun={studyDialogCrossRun}
          onClose={() => { if (!studyBusyKey) { setStudyDialogTarget(null); setStudyDialogError(null); setStudyDialogCrossRun(false) } }}
          onAdd={(workspaceId, decision) => { if (studyDialogTarget) void addTargetToStudyList(studyDialogTarget, workspaceId, decision) }}
          onCreate={(name) => { if (studyDialogTarget) void createStudyAndAddTarget(studyDialogTarget, name) }}
        />
      </div>
    </main>
  )
}
