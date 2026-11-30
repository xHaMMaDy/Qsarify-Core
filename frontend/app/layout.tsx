import type React from "react"
import type { Metadata } from "next"
import "./globals.css"
import "./qsarify-local-fonts.css"
import { AuthProvider } from "@/lib/contexts/AuthContext"
import ClientLayoutWrapper from "./ClientLayoutWrapper"
import { Toaster } from "@/components/ui/sonner"

export const metadata: Metadata = {
  title: "QSARify",
  description: "QSARify: an open-source GUI platform for reproducible QSAR workflows, from curated datasets to screening predictions.",
}

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-screen bg-background font-sans antialiased font-light">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-[100] focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-primary-foreground focus:outline-none"
        >
          Skip to main content
        </a>
        <AuthProvider>
          <ClientLayoutWrapper>{children}</ClientLayoutWrapper>
          <Toaster richColors position="bottom-right" toastOptions={{ role: "status", "aria-live": "polite" } as any} />
        </AuthProvider>
      </body>
    </html>
  )
}
