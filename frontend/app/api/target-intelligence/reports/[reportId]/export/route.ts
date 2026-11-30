import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"

export const dynamic = "force-dynamic"

function validId(value: string) {
  return /^[0-9a-f-]{36}$/i.test(value)
}

function markdownReport(report: Record<string, any>) {
  const lines = [`# QSARify Target Intelligence Report`, ``, `Report version: ${report.report_version || ""}`, `Question: ${report.query?.question || ""}`, `Retrieved: ${report.query?.retrieved_at || ""}`, ``]
  const ranking = report.provenance?.ranking || {}
  lines.push(`## Provenance`, ``, `Source records: ${(report.provenance?.sources || []).length}`, `Source types: ${(report.provenance?.source_types_requested || []).join(", ")}`, `Score version: ${ranking.score_version || ""}`, `Weights: ${JSON.stringify(ranking.weights || {})}`, ``)
  for (const source of report.provenance?.sources || []) {
    lines.push(`- ${source.stable_id || "unknown"}: ${source.title || "untitled"}${source.url ? ` (${source.url})` : ""}`)
  }
  if ((report.provenance?.source_errors || []).length > 0) {
    lines.push(``, `Source errors`, ``)
    for (const sourceError of report.provenance.source_errors) lines.push(`- ${sourceError.source_type || "source"}: ${sourceError.error || "unavailable"}`)
  }
  lines.push(``)
  for (const target of report.targets || []) {
    lines.push(`## ${target.rank}. ${target.canonical_name}`, ``)
    lines.push(`- UniProt: ${target.identifiers?.uniprot || "unresolved"}`)
    lines.push(`- ChEMBL: ${target.identifiers?.chembl_target || "unresolved"}`)
    lines.push(`- Biological relevance: ${target.scores?.biological_relevance ?? ""}`)
    lines.push(`- Evidence quality: ${target.scores?.evidence_quality ?? ""}`)
    lines.push(`- QSAR readiness: ${target.scores?.qsar_readiness ?? ""}`)
    lines.push(`- Confidence: ${target.scores?.confidence || ""}`, ``)
    lines.push(`- Evidence IDs: ${(target.evidence || []).join(", ") || "none"}`)
    if ((target.labels || []).length > 0) lines.push(`- Labels: ${target.labels.join("; ")}`)
    if ((target.missing_data || []).length > 0) lines.push(`- Missing/limited data: ${target.missing_data.join("; ")}`)
    lines.push(``)
  }
  lines.push(`## Limitations`, ``)
  for (const limitation of report.limitations || []) lines.push(`- ${limitation}`)
  lines.push(``, report.safety_notice || "Research support only.")
  return `${lines.join("\n")}\n`
}

function pdfEscape(value: string) {
  return value.replace(/[^\x20-\x7E]/g, "?").replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)")
}

function buildSimplePdf(report: Record<string, any>) {
  const lines = markdownReport(report).split("\n").flatMap((line) => {
    const chunks: string[] = []
    for (let index = 0; index < line.length || index === 0; index += 96) chunks.push(line.slice(index, index + 96))
    return chunks
  })
  const pageChunks: string[][] = []
  for (let index = 0; index < lines.length; index += 52) pageChunks.push(lines.slice(index, index + 52))
  const pageCount = Math.max(1, pageChunks.length)
  const fontObject = 3 + pageCount * 2
  const objects: string[] = []
  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>"
  objects[2] = `<< /Type /Pages /Kids [${pageChunks.map((_, index) => `${3 + index * 2} 0 R`).join(" ")}] /Count ${pageCount} >>`
  pageChunks.forEach((chunk, index) => {
    const pageObject = 3 + index * 2
    const contentObject = pageObject + 1
    const commands = ["BT", "/F1 9 Tf", "50 760 Td", ...chunk.map((line) => `(${pdfEscape(line)}) Tj 0 -13 Td`), "ET"].join("\n")
    objects[pageObject] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontObject} 0 R >> >> /Contents ${contentObject} 0 R >>`
    objects[contentObject] = `<< /Length ${Buffer.byteLength(commands, "ascii")} >>\nstream\n${commands}\nendstream`
  })
  objects[fontObject] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"
  let pdf = "%PDF-1.4\n%\xE2\xE3\xCF\xD3\n"
  const offsets = [0]
  for (let index = 1; index < objects.length; index += 1) {
    offsets[index] = Buffer.byteLength(pdf, "binary")
    pdf += `${index} 0 obj\n${objects[index]}\nendobj\n`
  }
  const xrefOffset = Buffer.byteLength(pdf, "binary")
  pdf += `xref\n0 ${objects.length}\n0000000000 65535 f \n`
  for (let index = 1; index < objects.length; index += 1) pdf += `${String(offsets[index]).padStart(10, "0")} 00000 n \n`
  pdf += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`
  return Buffer.from(pdf, "binary")
}

export async function GET(request: Request, { params }: { params: Promise<{ reportId: string }> }) {
  if (!validId((await params).reportId)) return NextResponse.json({ error: "Invalid report ID" }, { status: 400 })
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { data, error } = await supabase
    .from("ti_reports")
    .select("report, report_version")
    .eq("id", (await params).reportId)
    .eq("user_id", user.id)
    .maybeSingle()
  if (error) return NextResponse.json({ error: "Unable to load report" }, { status: 500 })
  if (!data) return NextResponse.json({ error: "Report not found" }, { status: 404 })

  const format = new URL(request.url).searchParams.get("format") || "json"
  if (format === "json") {
    return new NextResponse(JSON.stringify(data.report, null, 2), {
      headers: { "Content-Type": "application/json", "Content-Disposition": `attachment; filename="qsarify-report-${(await params).reportId}.json"` },
    })
  }
  if (format === "md") {
    return new NextResponse(markdownReport(data.report), {
      headers: { "Content-Type": "text/markdown; charset=utf-8", "Content-Disposition": `attachment; filename="qsarify-report-${(await params).reportId}.md"` },
    })
  }
  if (format === "pdf") {
    return new NextResponse(new Uint8Array(buildSimplePdf(data.report)), {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="qsarify-report-${(await params).reportId}.pdf"` },
    })
  }
  return NextResponse.json({ error: "Supported export formats are json, md, and pdf" }, { status: 400 })
}
