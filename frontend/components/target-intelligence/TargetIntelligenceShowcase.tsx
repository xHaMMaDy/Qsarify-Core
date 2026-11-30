"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { ArrowRight, Beaker, CheckCircle2, Database, FileSearch, FlaskConical, Sparkles, Target } from "lucide-react"
import { TARGET_INTELLIGENCE_EXAMPLES } from "@/lib/target-intelligence/research-examples"

const pipeline = [
  { label: "Research question", icon: FileSearch, tone: "text-rose-300" },
  { label: "Evidence retrieval", icon: Database, tone: "text-amber-200" },
  { label: "Target ranking", icon: Target, tone: "text-violet-300" },
  { label: "QSAR readiness", icon: FlaskConical, tone: "text-emerald-300" },
]

export default function TargetIntelligenceShowcase() {
  const [selectedId, setSelectedId] = useState(TARGET_INTELLIGENCE_EXAMPLES[0].id)
  const selected = useMemo(() => TARGET_INTELLIGENCE_EXAMPLES.find((item) => item.id === selectedId) || TARGET_INTELLIGENCE_EXAMPLES[0], [selectedId])
  const targetUrl = `/TargetIntelligence?question=${encodeURIComponent(selected.question)}`

  return <section id="target-intelligence-showcase" className="relative border-y border-stone-800/70 bg-stone-950/55 py-24"><div className="mx-auto grid max-w-6xl gap-12 px-4 sm:px-6 lg:grid-cols-[0.8fr_1.2fr] lg:px-8"><div className="flex flex-col justify-center"><div className="inline-flex w-fit items-center gap-2 rounded-full border border-rose-500/25 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.16em] text-rose-300"><Sparkles className="h-3.5 w-3.5" />Target Intelligence</div><h2 className="mt-5 text-4xl font-extrabold tracking-tight text-white sm:text-5xl">Start with a question. Follow the evidence.</h2><p className="mt-5 max-w-xl text-base leading-7 text-stone-300">Explore a deterministic preview of the workflow: choose a research question, open it in Target Intelligence, and decide when to retrieve live evidence.</p><div className="mt-8 space-y-3">{pipeline.map((item, index) => { const Icon = item.icon; return <div key={item.label} className="flex items-center gap-3"><span className={`flex h-9 w-9 items-center justify-center rounded-xl border border-stone-700 bg-stone-900/80 ${item.tone}`}><Icon className="h-4 w-4" /></span><span className="text-sm font-semibold text-stone-200">{item.label}</span>{index < pipeline.length - 1 && <ArrowRight className="ml-auto h-4 w-4 text-stone-700" />}</div> })}</div></div><div className="rounded-3xl border border-stone-700/80 bg-stone-950/90 p-5 shadow-2xl sm:p-7"><div className="flex items-center justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-stone-500">Curated starting points</p><h3 className="mt-2 text-2xl font-semibold text-white">Choose a research area</h3></div><Beaker className="h-6 w-6 text-violet-300" /></div><div className="mt-6 grid gap-3 sm:grid-cols-2">{TARGET_INTELLIGENCE_EXAMPLES.map((example) => <button type="button" key={example.id} onClick={() => setSelectedId(example.id)} className={`min-h-24 rounded-2xl border p-4 text-left transition ${selected.id === example.id ? "border-rose-400/50 bg-rose-500/10" : "border-stone-800 bg-stone-900/50 hover:border-stone-600"}`}><span className="text-[10px] font-semibold uppercase tracking-[0.15em] text-stone-500">{example.category}</span><span className="mt-2 block text-sm font-semibold text-stone-100">{example.label}</span></button>)}</div><div className="mt-5 rounded-2xl border border-violet-400/25 bg-violet-500/5 p-5"><div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.15em] text-violet-200"><CheckCircle2 className="h-4 w-4" />Selected question</div><p className="mt-3 text-sm leading-6 text-stone-200">{selected.question}</p><p className="mt-3 text-xs text-stone-500">Preview cue: {selected.sourceHint}. No live source is queried until you choose the search action.</p><Link href={targetUrl} className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-500">Open in Target Intelligence <ArrowRight className="h-4 w-4" /></Link></div></div></div></section>
}
