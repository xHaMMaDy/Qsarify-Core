import PublicDeploymentPage from "@/components/target-intelligence/PublicDeploymentPage"

export const dynamic = "force-dynamic"

export default async function Page({ params }: { params: Promise<{ deploymentId: string }> }) {
  const { deploymentId } = await params
  return <PublicDeploymentPage deploymentId={deploymentId} />
}
