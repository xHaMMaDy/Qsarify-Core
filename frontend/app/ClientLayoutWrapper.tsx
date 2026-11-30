"use client"

import type React from "react"
import { useState } from "react"
import { usePathname } from "next/navigation"
import { motion } from "framer-motion"
import Header from "@/components/shared/Header"
import ChangelogModal from "@/components/shared/ChangelogModal"
import Footer from "@/components/shared/Footer"
import MolecularHexGrid from "@/components/shared/MolecularHexGrid"
import FloatingParticles from "@/components/shared/FloatingParticles"
import { cn } from "@/lib/utils"
import StudyTray from "@/components/target-intelligence/StudyTray"

// Routes that bypass the shared layout entirely (API callbacks, etc.)
const BYPASS_ROUTES = ['/auth/callback']

export default function ClientLayoutWrapper({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  const [changelogModalOpen, setChangelogModalOpen] = useState(false)
  const pathname = usePathname()

  const isBypass = BYPASS_ROUTES.some(route =>
    pathname === route || pathname?.startsWith(route + '/')
  )
  const isDashboard = pathname === '/dashboard' || pathname?.startsWith('/dashboard/')

  if (isBypass) {
    return <>{children}</>
  }

  return (
    <div className="min-h-screen flex flex-col bg-stone-950 text-white">
      {/* Global background layers */}
      <div className="fixed inset-0 -z-10">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_hsl(20_14%_6%)_0%,_hsl(20_14%_4%)_50%,_hsl(0_0%_2%)_100%)]" />
        <div className="absolute -top-40 -left-40 w-[800px] h-[800px] bg-rose-600/[0.08] rounded-full blur-[160px]" />
        <div className="absolute -bottom-40 -right-40 w-[700px] h-[700px] bg-red-900/10 rounded-full blur-[140px]" />
        <motion.div
          animate={{ scale: [1, 1.15, 1], opacity: [0.04, 0.08, 0.04] }}
          transition={{ duration: 8, repeat: Infinity, ease: "easeInOut" }}
          className="absolute top-1/3 left-1/2 -translate-x-1/2 w-[900px] h-[900px] bg-rose-500/5 rounded-full blur-[200px]"
        />
        {/* Noise texture */}
        <div
          className="absolute inset-0 opacity-[0.035]"
          style={{
            backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='1'/%3E%3C/svg%3E")`,
            backgroundSize: "128px 128px",
          }}
        />
      </div>
      <MolecularHexGrid />
      <FloatingParticles />

      {/* Header */}
      <Header onChangelogOpen={() => setChangelogModalOpen(true)} />

      {/* Main content */}
      <main className={cn("flex-1 relative z-10", isDashboard ? "pt-14" : "pt-24")}>{children}</main>

      {/* Footer — hidden on dashboard */}
      {!isDashboard && <Footer />}

      <ChangelogModal isOpen={changelogModalOpen} onClose={() => setChangelogModalOpen(false)} />
      <StudyTray />
    </div>
  )
}
