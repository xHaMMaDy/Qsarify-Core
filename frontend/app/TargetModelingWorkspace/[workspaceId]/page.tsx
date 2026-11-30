import StudyWorkspaceView from "@/components/target-intelligence/StudyWorkspaceView"

export default async function StudyWorkspacePage({ params }: { params: Promise<{ workspaceId: string }> }) {
  return <StudyWorkspaceView workspaceId={(await params).workspaceId} />
}

