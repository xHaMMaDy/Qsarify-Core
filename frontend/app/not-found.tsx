// 404 page component
import Link from "next/link"

export default function NotFound() {
  return (
    <div className="min-h-screen bg-background text-foreground flex items-center justify-center p-4">
      <div className="text-center max-w-md">
        <div className="mb-8">
          <h1 className="text-6xl font-bold text-primary mb-4">404</h1>
          <h2 className="text-2xl font-bold mb-4">Page Not Found</h2>
          <p className="text-muted-foreground mb-8">The page you&apos;re looking for doesn&apos;t exist or has been moved.</p>
        </div>

        <div className="space-y-4">
          <Link
            href="/"
            className="inline-block bg-primary hover:bg-primary/90 text-primary-foreground font-bold py-3 px-6 rounded-lg transition"
          >
            Go Home
          </Link>

          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <Link href="/DataCollection" className="text-primary hover:text-primary/80 transition">
              Data Collection
            </Link>
            <Link href="/ModelBench" className="text-primary hover:text-primary/80 transition">
              Model Bench
            </Link>
            <Link href="/ModelPlayground" className="text-primary hover:text-primary/80 transition">
              Model Playground
            </Link>
            <Link href="/ADPredictModel" className="text-primary hover:text-primary/80 transition">
              AD Predict Model
            </Link>
          </div>
        </div>
      </div>
    </div>
  )
}
