import StudyWorkspaceView from "@/components/target-intelligence/StudyWorkspaceView"
import { STUDY_STEPS, type StudyStep } from "@/lib/target-intelligence/workspace-contracts"

export default async function StudyWorkspaceStepPage({ params }: { params: Promise<{ workspaceId: string; step: string }> }) {
  const step = STUDY_STEPS.includes((await params).step as StudyStep) ? (await params).step as StudyStep : "overview"
  return <StudyWorkspaceView workspaceId={(await params).workspaceId} initialStep={step} />
}

