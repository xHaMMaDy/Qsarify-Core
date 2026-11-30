import { NextResponse } from "next/server"
import { getServiceClient } from "@/lib/target-intelligence/workspace-server"

export const dynamic = "force-dynamic"
const UUID = /^[0-9a-f-]{36}$/i
const SAFE_SELECT = "id,workspace_id,name,display_name,description,scientific_notes,citations,visibility,status,task_type,architecture,model_family,target_vocabulary,model_card,public_prediction_modes,allow_public_predictions,allow_public_download,public_batch_limit,created_at,deployed_at"

export async function GET(_request: Request, { params }: { params: Promise<{ deploymentId: string }> }) {
  const { deploymentId } = await params
  if (!UUID.test(deploymentId)) return NextResponse.json({ error: "Invalid deployment ID" }, { status: 400 })
  const supabase = getServiceClient()
  if (!supabase) return NextResponse.json({ error: "Public deployment service is not configured" }, { status: 503 })
  const result = await supabase.from("ti_model_deployments").select(SAFE_SELECT).eq("id", deploymentId).in("visibility", ["public", "unlisted"]).eq("status", "ready").eq("allow_public_predictions", true).maybeSingle()
  if (result.error) return NextResponse.json({ error: "Unable to load public deployment" }, { status: 503 })
  if (!result.data) return NextResponse.json({ error: "Public deployment not found" }, { status: 404 })
  return NextResponse.json({ deployment: result.data })
}
