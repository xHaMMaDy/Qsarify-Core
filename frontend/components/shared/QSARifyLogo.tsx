"use client"

import { Atom } from "lucide-react"

export default function QSARifyLogo({ size = "sm", className = "" }: { size?: "sm" | "lg"; className?: string }) {
  const textSize = size === "sm" ? "text-lg" : "text-xl"
  const iconSize = size === "sm" ? "w-5 h-5" : "w-6 h-6"
  return (
    <span
      className={`inline-flex items-center gap-1.5 font-bold tracking-tight text-white ${textSize} ${className}`}
      style={{ fontFamily: "var(--font-heading)" }}
    >
      <Atom className={`${iconSize} text-rose-500`} />
      QSARify
    </span>
  )
}
