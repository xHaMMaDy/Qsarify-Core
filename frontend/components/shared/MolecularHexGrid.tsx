"use client"

import { motion, useScroll, useTransform } from "framer-motion"

export default function MolecularHexGrid() {
  const { scrollYProgress } = useScroll()
  const opacity = useTransform(scrollYProgress, [0, 0.3, 0.7, 1], [0.18, 0.08, 0.1, 0.18])

  const hexSvg = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='112' height='200'%3E%3Cpath d='M56 132L0 100L0 32L56 0L112 32L112 100L56 132L56 200' fill='none' stroke='%23e11d48' stroke-width='0.8'/%3E%3Cpath d='M56 0L56 68L0 100L0 168L56 200L112 168L112 100L56 68' fill='none' stroke='%23e11d48' stroke-width='0.5' opacity='0.6'/%3E%3C/svg%3E")`

  return (
    <motion.div
      className="fixed inset-0 z-0 pointer-events-none"
      style={{
        opacity,
        backgroundImage: hexSvg,
        backgroundSize: "112px 200px",
        backgroundRepeat: "repeat",
      }}
    />
  )
}
