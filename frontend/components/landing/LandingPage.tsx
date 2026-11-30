"use client"

import {
  motion,
  useScroll,
  useSpring,
  useInView,
  useTransform,
  AnimatePresence,
} from "framer-motion"
import Link from "next/link"
import Image from "next/image"
import { useState, useEffect, useRef } from "react"
import {
  ArrowRight,
  Target,
  Zap,
  Database,
  CheckCircle2,
  ChevronRight,
  Brain,
  FlaskConical,
  LineChart,
  Box,
  Play,
  ChevronDown,
  Check,
  X as XIcon,
  Sparkles,
  Atom,
  Users,
  GraduationCap,
  Quote,
} from "lucide-react"
import { MouseGlow } from "@/components/ui-library/effects/mouse-glow"
import MagneticWrap from "@/components/shared/MagneticWrap"

/* ─────────────────────────────────────────────────────────
   EASING CONSTANTS
   ───────────────────────────────────────────────────────── */
const EASE_OUT_QUART: [number, number, number, number] = [0.25, 1, 0.5, 1]
const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1]

/* ─────────────────────────────────────────────────────────
   ANIMATED COUNTER
   ───────────────────────────────────────────────────────── */
function AnimatedCounter({
  value,
  suffix = "",
  prefix = "",
  duration = 2,
}: {
  value: number | string
  suffix?: string
  prefix?: string
  duration?: number
}) {
  const ref = useRef(null)
  const isInView = useInView(ref, { once: true })
  const [count, setCount] = useState(0)

  useEffect(() => {
    if (isInView && typeof value === "number") {
      let start = 0
      const end = value
      const incrementTime = (duration * 1000) / end
      const timer = setInterval(() => {
        start += 1
        setCount(start)
        if (start >= end) clearInterval(timer)
      }, Math.max(incrementTime, 10))
      return () => clearInterval(timer)
    }
  }, [isInView, value, duration])

  return (
    <span ref={ref}>
      {prefix}
      {typeof value === "number" ? (isInView ? count : 0) : value}
      {suffix}
    </span>
  )
}

/* ─────────────────────────────────────────────────────────
   TYPING EFFECT
   ───────────────────────────────────────────────────────── */
function TypingEffect({ words, className }: { words: string[]; className?: string }) {
  const [currentWord, setCurrentWord] = useState(0)
  const [currentText, setCurrentText] = useState("")
  const [isDeleting, setIsDeleting] = useState(false)

  useEffect(() => {
    const word = words[currentWord]
    const timeout = setTimeout(
      () => {
        if (!isDeleting) {
          setCurrentText(word.substring(0, currentText.length + 1))
          if (currentText === word) {
            setTimeout(() => setIsDeleting(true), 2000)
          }
        } else {
          setCurrentText(word.substring(0, currentText.length - 1))
          if (currentText === "") {
            setIsDeleting(false)
            setCurrentWord((prev) => (prev + 1) % words.length)
          }
        }
      },
      isDeleting ? 50 : 100
    )
    return () => clearTimeout(timeout)
  }, [currentText, isDeleting, currentWord, words])

  return (
    <span className={className}>
      {currentText}
      <motion.span
        animate={{ opacity: [1, 0] }}
        transition={{ duration: 0.7, repeat: Infinity, repeatType: "reverse" }}
        className="inline-block w-[3px] h-[0.85em] bg-primary ml-1 align-middle rounded-full"
      />
    </span>
  )
}

/* ─────────────────────────────────────────────────────────
   ANIMATION VARIANTS
   ───────────────────────────────────────────────────────── */
const sectionVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.12, delayChildren: 0.1 },
  },
}

const itemVariants = {
  hidden: { opacity: 0, y: 40, filter: "blur(8px)" },
  visible: {
    opacity: 1,
    y: 0,
    filter: "blur(0px)",
    transition: { duration: 0.7, ease: EASE_OUT_QUART },
  },
}

/* ═══════════════════════════════════════════════════════════
   MAIN LANDING PAGE
   ═══════════════════════════════════════════════════════════ */
export default function MainLandingPage() {
  const [showStickyCTA, setShowStickyCTA] = useState(false)

  const { scrollYProgress } = useScroll()
  const scaleX = useSpring(scrollYProgress, { stiffness: 100, damping: 30, restDelta: 0.001 })
  const heroParallax = useTransform(scrollYProgress, [0, 0.3], [0, -80])
  const cardParallax = useTransform(scrollYProgress, [0, 0.3], [0, -40])

  useEffect(() => {
    const handleScroll = () => {
      setShowStickyCTA(window.scrollY > 600)
    }
    window.addEventListener("scroll", handleScroll, { passive: true })
    return () => window.removeEventListener("scroll", handleScroll)
  }, [])

  return (
    <div className="overflow-x-hidden">
      {/* ═══════ GLOBAL EFFECTS ═══════ */}

      {/* Scroll progress bar */}
      <motion.div
        className="fixed top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-primary via-primary/80 to-primary origin-left z-[60]"
        style={{ scaleX }}
      />

      {/* Sticky CTA */}
      <AnimatePresence>
        {showStickyCTA && (
          <motion.div
            initial={{ opacity: 0, y: 80, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 80, scale: 0.9 }}
            transition={{ type: "spring", stiffness: 300, damping: 25 }}
            className="fixed bottom-6 right-6 z-50"
          >
            <MagneticWrap>
              <Link
                href="/signup"
                className="group flex items-center gap-2 px-6 py-3.5 rounded-full bg-gradient-to-r from-primary to-primary text-primary-foreground font-semibold shadow-[0_8px_32px_var(--primary-glow-40)] hover:shadow-[0_12px_40px_var(--primary-glow-55)] transition-shadow duration-300"
              >
                <Sparkles className="w-4 h-4 group-hover:rotate-12 transition-transform" />
                Get Started Free
              </Link>
            </MagneticWrap>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Cursor glow */}
      <MouseGlow
        color="var(--primary-glow-12)"
        size={700}
        blur={180}
        opacity={0.5}
        followSpeed={0.04}
        pulseEffect={true}
        pulseSpeed={3}
        pulseScale={1.08}
      />

      {/* ═══════ HERO ═══════ */}
      <section id="home" className="relative pt-4 pb-20 md:pt-12 md:pb-32 min-h-[90vh] flex items-center">
        <div className="absolute top-20 left-1/2 -translate-x-1/2 w-[1200px] h-[600px] bg-primary/5 rounded-full blur-[120px] pointer-events-none" />

        <div className="max-w-[1400px] mx-auto px-6 relative">
          <div className="grid lg:grid-cols-2 gap-16 items-center">
            {/* Left — copy */}
            <motion.div style={{ y: heroParallax }} className="space-y-10">
              <motion.div
                variants={sectionVariants}
                initial="hidden"
                animate="visible"
                className="space-y-8"
              >
                <motion.div variants={itemVariants}>
                  <div className="inline-flex items-center gap-2.5 px-4 py-2 rounded-full bg-primary/10 border border-primary/20 backdrop-blur-sm">
                    <span className="relative flex h-2.5 w-2.5">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary/80 opacity-75" />
                      <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-primary" />
                    </span>
                    <span className="text-sm font-medium text-primary">Now in Public Beta</span>
                  </div>
                </motion.div>

                <motion.h1
                  variants={itemVariants}
                  className="text-5xl md:text-6xl lg:text-[5rem] font-extrabold leading-[0.95] tracking-tight"
                >
                  <span className="block text-foreground">Click. Predict.</span>
                  <TypingEffect
                    words={["Cure.", "Discover.", "Innovate.", "Transform."]}
                    className="text-primary"
                  />
                </motion.h1>

                <motion.p
                  variants={itemVariants}
                  className="text-lg md:text-xl text-muted-foreground max-w-lg leading-relaxed"
                >
                  The{" "}
                  <span className="text-foreground font-medium">open-source GUI platform</span> for QSAR drug
                  discovery. From ChEMBL datasets to interactive screening predictions for
                  Alzheimer&apos;s-related targets — without routine scripting.
                </motion.p>

                <motion.div variants={itemVariants} className="flex flex-col sm:flex-row gap-4">
                  <MagneticWrap>
                    <Link
                      href="/signup"
                      className="group inline-flex items-center justify-center gap-2 px-7 py-4 rounded-2xl bg-gradient-to-r from-primary to-primary text-primary-foreground font-semibold shadow-[0_8px_30px_var(--primary-glow-35)] hover:shadow-[0_12px_40px_var(--primary-glow-50)] active:translate-y-[2px] transition-all duration-300"
                    >
                      Get Started Free
                      <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                    </Link>
                  </MagneticWrap>
                  <Link
                    href="#demo"
                    className="group inline-flex items-center justify-center gap-3 px-7 py-4 rounded-2xl border border-border/80 text-foreground font-medium hover:border-muted-foreground hover:bg-background/50 active:translate-y-[2px] transition-all duration-300"
                    onClick={(e) => {
                      e.preventDefault()
                      document.querySelector("#demo")?.scrollIntoView({ behavior: "smooth" })
                    }}
                  >
                    <div className="w-8 h-8 rounded-full bg-primary/15 flex items-center justify-center border border-primary/30">
                      <Play className="w-3.5 h-3.5 text-primary ml-0.5" fill="currentColor" />
                    </div>
                    Watch Demo
                  </Link>
                </motion.div>

                <motion.div variants={itemVariants} className="flex items-center gap-4 pt-2">
                  <div className="flex -space-x-2.5">
                    {[
                      "https://images.unsplash.com/photo-1559839734-2b71ea197ec2?w=72&h=72&fit=crop&crop=face",
                      "https://images.unsplash.com/photo-1612349317150-e413f6a5b16d?w=72&h=72&fit=crop&crop=face",
                      "https://images.unsplash.com/photo-1594824476967-48c8b964273f?w=72&h=72&fit=crop&crop=face",
                      "https://images.unsplash.com/photo-1622253692010-333f2da6031d?w=72&h=72&fit=crop&crop=face",
                      "https://images.unsplash.com/photo-1551836022-d5d88e9218df?w=72&h=72&fit=crop&crop=face",
                    ].map((src, i) => (
                      <motion.img
                        key={i}
                        src={src}
                        alt="Researcher"
                        initial={{ scale: 0, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        transition={{ delay: 0.8 + i * 0.08, type: "spring", stiffness: 400 }}
                        className="w-9 h-9 rounded-full border-[2.5px] border-background object-cover"
                      />
                    ))}
                  </div>
                  <div className="text-sm">
                    <span className="text-foreground font-bold">250+</span>
                    <span className="text-muted-foreground ml-1">researchers trust QSARify</span>
                  </div>
                </motion.div>
              </motion.div>
            </motion.div>

            {/* Right — Hero card */}
            <motion.div style={{ y: cardParallax }} className="relative">
              <motion.div
                initial={{ opacity: 0, y: 60, rotateX: 8 }}
                animate={{ opacity: 1, y: 0, rotateX: 0 }}
                transition={{ duration: 1, delay: 0.3, ease: EASE_OUT_EXPO }}
                className="relative"
                style={{ perspective: 1200 }}
              >
                <motion.div
                  animate={{
                    scale: [1, 1.05, 1],
                    opacity: [0.3, 0.5, 0.3],
                    rotate: [0, 2, -2, 0],
                  }}
                  transition={{ duration: 6, repeat: Infinity, ease: "easeInOut" }}
                  className="absolute -inset-6 bg-gradient-to-r from-primary/20 via-primary/80/15 to-primary/20 rounded-[2rem] blur-3xl"
                />

                <div className="relative bg-background/70 backdrop-blur-2xl rounded-[1.75rem] border border-border/40 p-7 lg:p-9 shadow-[0_20px_80px_rgba(0,0,0,0.5)]">
                  <div className="flex items-center justify-between mb-7">
                    <div className="flex items-center gap-3">
                      <motion.div
                        whileHover={{ rotate: -10 }}
                        className="w-12 h-12 rounded-2xl bg-gradient-to-br from-primary to-primary flex items-center justify-center shadow-lg shadow-primary/25"
                      >
                        <Target className="w-6 h-6 text-foreground" />
                      </motion.div>
                      <div>
                        <div className="font-semibold text-foreground text-lg">
                          Alzheimer&apos;s Disease Model
                        </div>
                        <div className="text-xs text-muted-foreground tracking-wide">
                          MAO-B · COX-2 · VISFATIN · BACE1 · AChE
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 px-3 py-1.5 bg-emerald-500/10 rounded-full border border-emerald-500/20">
                      <span className="relative flex h-2 w-2">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-80" />
                        <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                      </span>
                      <span className="text-xs font-semibold text-emerald-400">Active</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-3 mb-6">
                    {[
                      { label: "Scaffold PR-AUC", value: "0.966±0.006", accent: "text-primary" },
                      { label: "Targets", value: "5", accent: "text-primary/80" },
                      { label: "Features", value: "2,058", accent: "text-emerald-400" },
                    ].map((m, i) => (
                      <motion.div
                        key={m.label}
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: 0.6 + i * 0.1 }}
                        className="bg-border/60 rounded-xl p-4 text-center border border-border/30 hover:border-muted-foreground/40 transition-colors"
                      >
                        <div className={`text-2xl font-bold tabular-nums ${m.accent}`}>{m.value}</div>
                        <div className="text-[11px] text-muted-foreground mt-1 uppercase tracking-wider">
                          {m.label}
                        </div>
                      </motion.div>
                    ))}
                  </div>

                  <div className="bg-border/40 rounded-xl p-4 h-36 flex items-end gap-1.5 border border-border/20">
                    {[65, 45, 80, 55, 90, 70, 85, 60, 95, 75, 88, 72].map((h, i) => (
                      <motion.div
                        key={i}
                        initial={{ height: 0 }}
                        animate={{ height: `${h}%` }}
                        transition={{
                          duration: 0.6,
                          delay: 0.5 + i * 0.05,
                          ease: EASE_OUT_QUART,
                        }}
                        className="flex-1 bg-gradient-to-t from-primary/80 to-primary/80/90 rounded-sm hover:from-primary hover:to-primary/60 transition-colors cursor-pointer"
                      />
                    ))}
                  </div>

                  <div className="mt-6 flex items-center justify-between">
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                      Model validated & deployed
                    </div>
                    <button className="text-sm font-semibold text-primary hover:text-primary flex items-center gap-1 transition-colors group">
                      View Details
                      <ChevronRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
                    </button>
                  </div>
                </div>

                {/* Floating badges */}
                <motion.div
                  initial={{ opacity: 0, x: -30, scale: 0.9 }}
                  animate={{ opacity: 1, x: 0, scale: 1 }}
                  transition={{ delay: 0.9, type: "spring", stiffness: 200 }}
                  className="absolute -left-8 top-[45%] bg-background/90 backdrop-blur-xl rounded-2xl border border-border/40 p-3.5 shadow-[0_8px_30px_rgba(0,0,0,0.4)]"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center border border-primary/20">
                      <Zap className="w-5 h-5 text-primary/80" />
                    </div>
                    <div>
                      <div className="text-[10px] text-muted-foreground uppercase tracking-wider">
                        Training
                      </div>
                      <div className="text-sm font-bold text-foreground">2.4 min</div>
                    </div>
                  </div>
                </motion.div>

                <motion.div
                  initial={{ opacity: 0, x: 30, scale: 0.9 }}
                  animate={{ opacity: 1, x: 0, scale: 1 }}
                  transition={{ delay: 1.1, type: "spring", stiffness: 200 }}
                  className="absolute -right-6 bottom-1/4 bg-background/90 backdrop-blur-xl rounded-2xl border border-border/40 p-3.5 shadow-[0_8px_30px_rgba(0,0,0,0.4)]"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center border border-primary/20">
                      <Database className="w-5 h-5 text-primary" />
                    </div>
                    <div>
                      <div className="text-[10px] text-muted-foreground uppercase tracking-wider">
                        Compounds
                      </div>
                      <div className="text-sm font-bold text-foreground">8,234</div>
                    </div>
                  </div>
                </motion.div>
              </motion.div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* ═══════ STATS BAR ═══════ */}
      <section className="py-20 border-y border-border/50 relative">
        <div className="absolute inset-0 bg-gradient-to-r from-transparent via-primary/20/5 to-transparent" />
        <div className="max-w-[1400px] mx-auto px-6 relative">
          <motion.div
            variants={sectionVariants}
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true, margin: "-100px" }}
            className="grid grid-cols-2 md:grid-cols-4 gap-10"
          >
            {[
              { value: 12, suffix: "+", prefix: "", label: "ML Classifiers", icon: Brain },
              { value: 5, suffix: "", prefix: "", label: "Configured Targets", icon: Target },
              { value: 2058, suffix: "", prefix: "", label: "Built-in Features", icon: Database },
              { value: "GUI", suffix: "", prefix: "", label: "Graphical Workflow", icon: Sparkles },
            ].map((stat, i) => (
              <motion.div key={i} variants={itemVariants} className="text-center group">
                <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-primary/[0.08] border border-primary/15 mb-4 mx-auto group-hover:bg-primary/15 transition-colors">
                  <stat.icon className="w-5 h-5 text-primary" />
                </div>
                <div className="text-4xl md:text-5xl font-extrabold text-foreground tabular-nums">
                  <AnimatedCounter
                    value={stat.value}
                    suffix={stat.suffix}
                    prefix={stat.prefix}
                    duration={2}
                  />
                </div>
                <div className="text-sm text-muted-foreground mt-2 font-medium uppercase tracking-wider">
                  {stat.label}
                </div>
              </motion.div>
            ))}
          </motion.div>
        </div>
      </section>

      {/* ═══════ TECH STACK MARQUEE ═══════ */}
      <section className="py-14 overflow-hidden">
        <div className="max-w-[1400px] mx-auto px-6">
          <p className="text-center text-xs text-muted-foreground mb-8 uppercase tracking-[0.2em] font-medium">
            Built with State-of-the-Art ML Algorithms
          </p>
          <div className="relative overflow-hidden">
            <div className="absolute left-0 top-0 bottom-0 w-48 bg-gradient-to-r from-background to-transparent z-10 pointer-events-none" />
            <div className="absolute right-0 top-0 bottom-0 w-48 bg-gradient-to-l from-background to-transparent z-10 pointer-events-none" />
            <motion.div
              animate={{ x: [0, -1700] }}
              transition={{ duration: 45, repeat: Infinity, ease: "linear" }}
              className="flex gap-6"
            >
              {[...Array(2)].map((_, setIndex) => (
                <div key={setIndex} className="flex gap-6 shrink-0">
                  {[
                    { name: "Random Forest", icon: "🌲" },
                    { name: "XGBoost", icon: "⚡" },
                    { name: "LightGBM", icon: "💡" },
                    { name: "CatBoost", icon: "🐱" },
                    { name: "SVC", icon: "📐" },
                    { name: "MLP", icon: "🧠" },
                    { name: "KNN", icon: "🎯" },
                    { name: "Decision Tree", icon: "🌳" },
                    { name: "AdaBoost", icon: "🚀" },
                    { name: "Gaussian NB", icon: "📉" },
                    { name: "RDKit", icon: "⚗️" },
                    { name: "Morgan FP", icon: "🔑" },
                    { name: "Gradient Boosting", icon: "📈" },
                    { name: "Logistic Regression", icon: "📊" },
                  ].map((tech, i) => (
                    <div
                      key={`${setIndex}-${i}`}
                      className="flex items-center gap-3 px-5 py-3 rounded-xl bg-background/40 border border-border/60 hover:border-border transition-colors"
                    >
                      <span className="text-xl">{tech.icon}</span>
                      <span className="text-sm font-medium text-muted-foreground whitespace-nowrap">
                        {tech.name}
                      </span>
                    </div>
                  ))}
                </div>
              ))}
            </motion.div>
          </div>
        </div>
      </section>

      {/* ═══════ HOW IT WORKS ═══════ */}
      <section id="how-it-works" className="py-24 relative">
        <div className="max-w-[1400px] mx-auto px-6">
          <motion.div
            variants={sectionVariants}
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true, margin: "-100px" }}
          >
            <motion.div variants={itemVariants} className="text-center mb-20">
              <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-primary/[0.08] border border-primary/15 mb-6">
                <Atom className="w-3.5 h-3.5 text-primary" />
                <span className="text-xs font-semibold text-primary uppercase tracking-wider">
                  Workflow
                </span>
              </div>
              <h2 className="text-4xl md:text-5xl font-extrabold text-foreground mb-4">How It Works</h2>
              <p className="text-muted-foreground max-w-xl mx-auto text-lg">
                From raw data to drug candidate in four focused steps
              </p>
            </motion.div>

            <div className="relative">
              <div className="hidden md:block absolute top-24 left-[12.5%] right-[12.5%] h-[2px] bg-gradient-to-r from-transparent via-border to-transparent" />

              <div className="grid md:grid-cols-4 gap-8">
                {[
                  {
                    step: "01",
                    title: "Connect",
                    subtitle: "ChEMBL Database",
                    desc: "Access millions of bioactivity data points from the world's largest open medicinal chemistry database.",
                    icon: Database,
                  },
                  {
                    step: "02",
                    title: "Collect",
                    subtitle: "Bioactivity Data",
                    desc: "Stream, filter, and preprocess compound data for your specific protein target with real-time progress.",
                    icon: LineChart,
                  },
                  {
                    step: "03",
                    title: "Train",
                    subtitle: "ML Models",
                    desc: "Train 12+ classifiers with hyperparameter tuning — compare accuracy, AUC-ROC, and confusion matrices.",
                    icon: Brain,
                  },
                  {
                    step: "04",
                    title: "Predict",
                    subtitle: "New Compounds",
                    desc: "Test novel molecules against Alzheimer's targets instantly. Get confidence scores and export results.",
                    icon: Target,
                  },
                ].map((item, i) => (
                  <motion.div key={i} variants={itemVariants} className="relative">
                    <motion.div
                      whileHover={{ y: -10, transition: { duration: 0.25, ease: EASE_OUT_QUART } }}
                      className="bg-background/40 rounded-2xl p-7 border border-border/60 hover:border-primary/25 transition-all duration-300 h-full group hover:shadow-[0_8px_40px_var(--primary-glow-08)]"
                    >
                      <div className="flex items-center justify-between mb-5">
                        <span className="text-5xl font-black text-border/80 group-hover:text-primary/20 transition-colors">
                          {item.step}
                        </span>
                        <div className="w-11 h-11 rounded-xl bg-primary/10 flex items-center justify-center border border-primary/20 group-hover:bg-primary/20 transition-colors">
                          <item.icon className="w-5 h-5 text-primary" />
                        </div>
                      </div>
                      <h3 className="text-xl font-bold text-foreground mb-1">{item.title}</h3>
                      <p className="text-sm text-primary/80 font-medium mb-3">{item.subtitle}</p>
                      <p className="text-sm text-muted-foreground leading-relaxed">{item.desc}</p>
                    </motion.div>
                  </motion.div>
                ))}
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* ═══════ VIDEO DEMO ═══════ */}
      {/* TODO: Make togglable through admin dashboard. Admin adds a direct video link that runs inline. */}
      <section className="py-24 relative hidden">
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-background/20 to-transparent" />
        <div className="max-w-[1400px] mx-auto px-6 relative">
          <motion.div
            variants={sectionVariants}
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true, margin: "-100px" }}
          >
            <motion.div variants={itemVariants} className="text-center mb-14">
              <h2 className="text-4xl md:text-5xl font-extrabold text-foreground mb-4">
                See QSARify in Action
              </h2>
              <p className="text-muted-foreground max-w-xl mx-auto text-lg">
                Watch how researchers accelerate drug discovery workflows
              </p>
            </motion.div>

            <motion.div variants={itemVariants} className="max-w-4xl mx-auto">
              <motion.div
                whileHover={{ scale: 1.01, transition: { duration: 0.3 } }}
                className="relative aspect-video rounded-2xl overflow-hidden bg-background border border-border/60 shadow-[0_20px_60px_rgba(0,0,0,0.35)] group cursor-pointer"
              >
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-gradient-to-br from-background via-primary/20/10 to-background">
                  <motion.div
                    whileHover={{ scale: 1.12 }}
                    className="w-20 h-20 rounded-full bg-primary/15 flex items-center justify-center mb-4 border border-primary/25 group-hover:bg-primary/25 transition-colors"
                  >
                    <Play className="w-8 h-8 text-primary ml-1" fill="currentColor" />
                  </motion.div>
                  <p className="text-muted-foreground text-sm">Click to play demo video</p>
                </div>
                <div className="absolute top-4 left-4 flex items-center gap-1.5">
                  <div className="w-3 h-3 rounded-full bg-primary" />
                  <div className="w-3 h-3 rounded-full bg-yellow-500" />
                  <div className="w-3 h-3 rounded-full bg-green-500" />
                </div>
              </motion.div>
            </motion.div>
          </motion.div>
        </div>
      </section>

      {/* ═══════ LIVE DEMO WIDGET ═══════ */}
      <section id="demo" className="py-24">
        <div className="max-w-[1400px] mx-auto px-6">
          <motion.div
            variants={sectionVariants}
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true, margin: "-100px" }}
          >
            <motion.div variants={itemVariants} className="text-center mb-14">
              <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-primary/[0.08] border border-primary/15 mb-6">
                <Zap className="w-3.5 h-3.5 text-primary" />
                <span className="text-xs font-semibold text-primary uppercase tracking-wider">
                  Interactive
                </span>
              </div>
              <h2 className="text-4xl md:text-5xl font-extrabold text-foreground mb-4">Try It Now</h2>
              <p className="text-muted-foreground max-w-xl mx-auto text-lg">
                Open the validated AD Predict workflow and run the built-in model after signing in
              </p>
            </motion.div>

            <motion.div variants={itemVariants} className="max-w-2xl mx-auto">
              <div className="bg-background/60 backdrop-blur rounded-2xl border border-border/60 p-8 shadow-[0_12px_40px_rgba(0,0,0,0.3)]">
                <div className="flex items-center gap-3 mb-6">
                  <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-primary to-primary flex items-center justify-center shadow-lg shadow-primary/20">
                    <Target className="w-5 h-5 text-foreground" />
                  </div>
                  <div>
                    <h3 className="font-bold text-foreground">AD Predict</h3>
                    <p className="text-xs text-muted-foreground">
                      Validated built-in model workflow
                    </p>
                  </div>
                </div>

                <div className="space-y-5">
                  <p className="text-sm text-muted-foreground leading-relaxed">
                    Run the built-in QSAR model against the five configured Alzheimer&apos;s-related targets after signing in.
                    This public landing page does not generate simulated prediction results.
                  </p>
                  <MagneticWrap>
                    <Link
                      href="/login?redirect=/ADPredictModel"
                      className="w-full py-3.5 rounded-xl bg-gradient-to-r from-primary to-primary text-primary-foreground font-semibold hover:shadow-[0_4px_20px_var(--primary-glow-35)] active:translate-y-[2px] transition-all flex items-center justify-center gap-2"
                    >
                      <Zap className="w-4 h-4" />
                      Open AD Predict
                    </Link>
                  </MagneticWrap>
                </div>
              </div>
            </motion.div>
          </motion.div>
        </div>
      </section>

      {/* ═══════ FEATURES ═══════ */}
      <section id="features" className="py-24 relative">
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-background/15 to-transparent" />
        <div className="max-w-[1400px] mx-auto px-6 relative">
          <motion.div
            variants={sectionVariants}
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true, margin: "-100px" }}
          >
            <motion.div variants={itemVariants} className="text-center mb-20">
              <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-primary/[0.08] border border-primary/15 mb-6">
                <Sparkles className="w-3.5 h-3.5 text-primary" />
                <span className="text-xs font-semibold text-primary uppercase tracking-wider">
                  Capabilities
                </span>
              </div>
              <h2 className="text-4xl md:text-5xl font-extrabold text-foreground mb-4">
                Platform Features
              </h2>
              <p className="text-muted-foreground max-w-xl mx-auto text-lg">
                Everything you need to accelerate drug discovery research
              </p>
            </motion.div>

            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
              {[
                {
                  icon: Database,
                  title: "ChEMBL Data Collection",
                  desc: "Real-time SSE streaming from ChEMBL with target protein analysis, classification, and CSV export.",
                },
                {
                  icon: Brain,
                  title: "Model Training Pipeline",
                  desc: "Hyperparameter tuning, background processing, progress monitoring, and comprehensive performance metrics.",
                },
                {
                  icon: FlaskConical,
                  title: "SMILES Visualization",
                  desc: "Render molecular structures from SMILES strings with interactive SmilesDrawer integration.",
                },
                {
                  icon: Target,
                  title: "Multi-Target Prediction",
                  desc: "Predict against MAO-B, COX-2, VISFATIN, BACE1, and AChE targets with confidence scoring.",
                },
                {
                  icon: LineChart,
                  title: "Model Playground",
                  desc: "Test models in trusted deployments, compare results, and track prediction history.",
                },
                {
                  icon: Box,
                  title: "3D Molecular Visuals",
                  desc: "Immersive Three.js particle background with interactive 3D molecular graphics.",
                },
              ].map((f, i) => (
                <motion.div
                  key={i}
                  variants={itemVariants}
                  whileHover={{
                    y: -8,
                    transition: { duration: 0.25, ease: EASE_OUT_QUART },
                  }}
                  className="bg-background/40 rounded-2xl p-7 border border-border/50 hover:border-primary/20 transition-all duration-300 group cursor-pointer hover:shadow-[0_8px_40px_var(--primary-glow-06)]"
                >
                  <div className="w-12 h-12 rounded-xl bg-primary/[0.08] flex items-center justify-center mb-5 border border-primary/15 group-hover:bg-primary/15 transition-colors">
                    <f.icon className="w-6 h-6 text-primary" />
                  </div>
                  <h3 className="font-bold text-foreground mb-2 text-lg">{f.title}</h3>
                  <p className="text-sm text-muted-foreground leading-relaxed">{f.desc}</p>
                </motion.div>
              ))}
            </div>
          </motion.div>
        </div>
      </section>

      {/* ═══════ PLATFORM MODULES ═══════ */}
      <section id="platform" className="py-24 relative">
        <div className="max-w-[1400px] mx-auto px-6">
          <motion.div
            variants={sectionVariants}
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true, margin: "-100px" }}
          >
            <motion.div variants={itemVariants} className="text-center mb-20">
              <h2 className="text-4xl md:text-5xl font-extrabold text-foreground mb-4">
                Platform Modules
              </h2>
              <p className="text-muted-foreground max-w-xl mx-auto text-lg">
                Specialized tools for every stage of drug discovery
              </p>
            </motion.div>

            <div className="grid md:grid-cols-2 gap-6">
              {[
                {
                  title: "Data Collection",
                  desc: "Stream bioactivity data from ChEMBL with real-time progress. Filter by target protein, visualize results, export to CSV.",
                  icon: Database,
                  link: "/DataCollection",
                },
                {
                  title: "ModelBench",
                  desc: "Train models with hyperparameter tuning and staged controls. Monitor progress and compare classifier performance side-by-side.",
                  icon: Brain,
                  link: "/ModelBench",
                },
                {
                  title: "Model Playground",
                  desc: "Test trusted models with SMILES inputs and review results in authorized deployments.",
                  icon: FlaskConical,
                  link: "/ModelPlayground",
                },
                {
                  title: "AD Predict",
                  desc: "Predict bioactivity against all 5 Alzheimer's disease protein targets simultaneously. Comprehensive analysis in seconds.",
                  icon: Target,
                  link: "/ADPredictModel",
                },
              ].map((mod, i) => (
                <motion.div
                  key={i}
                  variants={itemVariants}
                  whileHover={{
                    y: -6,
                    transition: { duration: 0.25, ease: EASE_OUT_QUART },
                  }}
                  className="bg-background/40 rounded-2xl p-8 border border-border/50 hover:border-primary/20 transition-all duration-300 group hover:shadow-[0_8px_40px_var(--primary-glow-06)]"
                >
                  <div className="flex items-start gap-5">
                    <div className="w-14 h-14 rounded-xl bg-primary/[0.08] flex items-center justify-center flex-shrink-0 border border-primary/15 group-hover:bg-primary/15 transition-colors">
                      <mod.icon className="w-7 h-7 text-primary" />
                    </div>
                    <div className="flex-1">
                      <h3 className="text-xl font-bold text-foreground mb-2">{mod.title}</h3>
                      <p className="text-muted-foreground mb-5 leading-relaxed">{mod.desc}</p>
                      <Link
                        href={mod.link}
                        className="inline-flex items-center gap-2 text-sm font-semibold text-primary hover:text-primary transition-colors group/link"
                      >
                        Open Module
                        <ArrowRight className="w-4 h-4 group-hover/link:translate-x-1.5 transition-transform" />
                      </Link>
                    </div>
                  </div>
                </motion.div>
              ))}
            </div>
          </motion.div>
        </div>
      </section>

      {/* ═══════ COMPARISON TABLE ═══════ */}
      <section className="py-24 relative">
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-background/15 to-transparent" />
        <div className="max-w-[1400px] mx-auto px-6 relative">
          <motion.div
            variants={sectionVariants}
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true, margin: "-100px" }}
          >
            <motion.div variants={itemVariants} className="text-center mb-16">
              <h2 className="text-4xl md:text-5xl font-extrabold text-foreground mb-4">
                QSARify vs Traditional
              </h2>
              <p className="text-muted-foreground max-w-xl mx-auto text-lg">
                See how much time you save with our streamlined platform
              </p>
            </motion.div>

            <motion.div variants={itemVariants} className="max-w-4xl mx-auto">
              <div className="grid grid-cols-3 gap-4 mb-4 px-5 text-sm font-semibold">
                <div className="text-muted-foreground uppercase tracking-wider text-xs">Feature</div>
                <div className="text-center text-muted-foreground uppercase tracking-wider text-xs">
                  Traditional
                </div>
                <div className="text-center text-primary uppercase tracking-wider text-xs">
                  QSARify
                </div>
              </div>
              {[
                {
                  feature: "Data Collection",
                  traditional: "Manual downloads",
                  qsarify: "Real-time SSE streaming",
                },
                {
                  feature: "Molecule Visualization",
                  traditional: "External tools",
                  qsarify: "Built-in SmilesDrawer",
                },
                {
                  feature: "Model Training",
                  traditional: "Python scripts",
                  qsarify: "GUI with monitoring",
                },
                {
                  feature: "Hyperparameter Tuning",
                  traditional: "Manual config",
                  qsarify: "Guided interface",
                },
                {
                  feature: "Model Testing",
                  traditional: "Write inference code",
                  qsarify: "Security-gated model testing",
                },
                {
                  feature: "AD Drug Prediction",
                  traditional: "Custom pipeline",
                  qsarify: "5 targets ready to use",
                },
              ].map((item, i) => (
                <motion.div
                  key={i}
                  initial={{ opacity: 0, x: -20 }}
                  whileInView={{ opacity: 1, x: 0 }}
                  viewport={{ once: true }}
                  transition={{ delay: i * 0.08, ease: EASE_OUT_QUART }}
                  className="grid grid-cols-3 gap-4 p-4 rounded-xl bg-background/30 border border-border/40 mb-2 hover:border-border/50 transition-colors"
                >
                  <div className="font-semibold text-foreground">{item.feature}</div>
                  <div className="text-center flex items-center justify-center gap-2">
                    <XIcon className="w-4 h-4 text-border" />
                    <span className="text-muted-foreground text-sm">{item.traditional}</span>
                  </div>
                  <div className="text-center flex items-center justify-center gap-2">
                    <Check className="w-4 h-4 text-emerald-400" />
                    <span className="text-primary font-medium text-sm">{item.qsarify}</span>
                  </div>
                </motion.div>
              ))}
            </motion.div>
          </motion.div>
        </div>
      </section>

      {/* ═══════ FAQ ═══════ */}
      <section id="faq" className="py-24">
        <div className="max-w-[1400px] mx-auto px-6">
          <motion.div
            variants={sectionVariants}
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true, margin: "-100px" }}
          >
            <motion.div variants={itemVariants} className="text-center mb-16">
              <h2 className="text-4xl md:text-5xl font-extrabold text-foreground mb-4">FAQ</h2>
              <p className="text-muted-foreground max-w-xl mx-auto text-lg">
                Common questions about QSAR modeling and the platform
              </p>
            </motion.div>

            <div className="max-w-3xl mx-auto space-y-3">
              {[
                {
                  q: "What is QSARify?",
                  a: "QSARify is an open-source GUI platform for QSAR drug discovery, focused on Alzheimer's disease research. It offers ChEMBL data collection, model training with 12+ classifiers, and interactive bioactivity screening.",
                },
                {
                  q: "What protein targets are supported?",
                  a: "QSARify includes a bundled model artifact for five configured Alzheimer's-related targets: MAO-B, COX-2, VISFATIN, BACE1, and AChE. Its outputs are screening predictions and are not clinical decisions.",
                },
                {
                  q: "What platform modules are available?",
                  a: "The platform includes Data Collection (ChEMBL streaming), ModelBench (training & tuning), Model Playground (model testing), and AD Predict (multi-target predictions).",
                },
                {
                  q: "Do I need coding skills?",
                  a: "QSARify provides a graphical workflow designed to avoid routine scripting. Advanced users can also inspect and run the underlying frontend, backend, and experiment code.",
                },
                {
                  q: "What visualization features are included?",
                  a: "3D molecular backgrounds (Three.js), SMILES structure rendering (SmilesDrawer), model performance charts (Recharts), and interactive data tables for compound analysis.",
                },
              ].map((faq, i) => (
                <motion.details
                  key={i}
                  variants={itemVariants}
                  className="group bg-background/30 rounded-xl border border-border/50 overflow-hidden hover:border-border/60 transition-colors"
                >
                  <summary className="flex items-center justify-between p-6 cursor-pointer list-none select-none">
                    <span className="font-semibold text-foreground pr-4">{faq.q}</span>
                    <ChevronDown className="w-5 h-5 text-muted-foreground group-open:rotate-180 transition-transform duration-300 flex-shrink-0" />
                  </summary>
                  <div className="px-6 pb-6 text-muted-foreground leading-relaxed -mt-1">{faq.a}</div>
                </motion.details>
              ))}
            </div>
          </motion.div>
        </div>
      </section>

      {/* ═══════ TEAM ═══════ */}
      <section id="team" className="py-24 relative">
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-background/15 to-transparent" />
        <div className="max-w-[1400px] mx-auto px-6 relative">
          <motion.div
            variants={sectionVariants}
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true, margin: "-100px" }}
          >
            <motion.div variants={itemVariants} className="text-center mb-20">
              <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-primary/[0.08] border border-primary/15 mb-6">
                <Users className="w-3.5 h-3.5 text-primary" />
                <span className="text-xs font-semibold text-primary uppercase tracking-wider">
                  Our Team
                </span>
              </div>
              <h2 className="text-4xl md:text-5xl font-extrabold text-foreground mb-4">
                Meet the Researchers
              </h2>
              <p className="text-muted-foreground max-w-xl mx-auto text-lg">
                A passionate team from Nile University dedicated to advancing computational drug discovery
              </p>
            </motion.div>

            {/* Team grid */}
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5 mb-12">
              {[
                {
                  image: "https://i.imgur.com/YlZkvAJ.png",
                  name: "Ibrahim Abdelkarim Hammad",
                  role: "Bioinformatician",
                  quote: "In the heart of every sequence lies a story waiting to be told.",
                  initials: "IH",
                },
                {
                  image: "https://i.imgur.com/vCNBi77.jpeg",
                  name: "Mira Moheb Attia",
                  role: "Bioinformatician",
                  quote: "Machine learning reveals the underlying mechanisms of disease.",
                  initials: "MM",
                },
                {
                  image: "https://i.imgur.com/Cp8PTLS.png",
                  name: "Abdelrahman Wagih",
                  role: "Biotechnologist",
                  quote: "A robust API bridges complex data and scientific discovery.",
                  initials: "AW",
                },
                {
                  image: "https://i.imgur.com/BSOeTz9.jpeg",
                  name: "Reem Sharaf El-Deen Hassan",
                  role: "Bioinformatician",
                  quote: "The best UI makes complex tools feel intuitive.",
                  initials: "RS",
                },
                {
                  image: "https://i.imgur.com/c8M9LC1.jpeg",
                  name: "Lorance Gergis Labeeb",
                  role: "Biotechnologist",
                  quote: "Computational chemistry predicts before a test tube is touched.",
                  initials: "LG",
                },
                {
                  image: "https://i.imgur.com/rkeMEQ9.png",
                  name: "Amr Mohamed ElHefnawy",
                  role: "Teaching Assistant & Advisor",
                  quote: "Teaching to find the signal in the noise of genomic data.",
                  initials: "AE",
                },
              ].map((member, i) => (
                <motion.div
                  key={member.name}
                  variants={itemVariants}
                  whileHover={{
                    y: -6,
                    transition: { duration: 0.25, ease: EASE_OUT_QUART },
                  }}
                  className="relative bg-background/40 rounded-2xl border border-border/50 p-6 hover:border-primary/20 transition-all duration-300 group hover:shadow-[0_8px_40px_var(--primary-glow-06)]"
                >
                  {/* Subtle quote mark */}
                  {member.quote && (
                    <Quote className="absolute top-5 right-5 w-8 h-8 text-border/60 group-hover:text-primary/10 transition-colors" />
                  )}

                  <div className="flex items-start gap-4">
                    {/* Avatar */}
                    <div className="relative flex-shrink-0">
                      <div className="absolute -inset-1 bg-gradient-to-br from-primary/40 to-primary/40 rounded-full blur-md opacity-0 group-hover:opacity-60 transition-opacity duration-500" />
                      <Image
                        src={member.image}
                        alt={member.name}
                        width={64}
                        height={64}
                        sizes="64px"
                        className="relative w-16 h-16 rounded-full object-cover border-2 border-border/60 group-hover:border-primary/30 transition-colors duration-300"
                        onError={(e) => {
                          const target = e.target as HTMLImageElement
                          target.style.display = "none"
                          target.nextElementSibling?.classList.remove("hidden")
                        }}
                      />
                      <div className="hidden relative w-16 h-16 rounded-full bg-border border-2 border-border/60 items-center justify-center text-sm font-bold text-muted-foreground">
                        {member.initials}
                      </div>
                    </div>

                    {/* Info */}
                    <div className="flex-1 min-w-0">
                      <h3 className="font-bold text-foreground text-[15px] leading-snug mb-0.5">
                        {member.name}
                      </h3>
                      {member.role && (
                        <p className="text-xs font-medium text-primary/80 mb-3">{member.role}</p>
                      )}
                      {member.quote && (
                        <p className="text-sm text-muted-foreground leading-relaxed italic border-l-2 border-border/60 group-hover:border-primary/30 pl-3 transition-colors duration-300">
                          &ldquo;{member.quote}&rdquo;
                        </p>
                      )}
                    </div>
                  </div>
                </motion.div>
              ))}
            </div>

            {/* Supervisor — featured card */}
            <motion.div variants={itemVariants} className="max-w-2xl mx-auto">
              <motion.div
                whileHover={{
                  y: -4,
                  transition: { duration: 0.25, ease: EASE_OUT_QUART },
                }}
                className="relative rounded-2xl border border-primary/15 overflow-hidden group hover:border-primary/25 transition-all duration-300 hover:shadow-[0_12px_50px_var(--primary-glow-08)]"
              >
                {/* Background gradient */}
                <div className="absolute inset-0 bg-gradient-to-br from-primary/30/20 via-background/60 to-background/60" />
                <div className="absolute top-0 right-0 w-48 h-48 bg-primary/[0.07] rounded-full blur-[80px] pointer-events-none" />

                <div className="relative p-8 flex flex-col sm:flex-row items-center gap-6 text-center sm:text-left">
                  {/* Avatar */}
                  <div className="relative flex-shrink-0">
                    <div className="absolute -inset-1.5 bg-gradient-to-br from-primary/50 to-primary/50 rounded-full blur-lg opacity-40 group-hover:opacity-65 transition-opacity duration-500" />
                    <Image
                      src="https://i.imgur.com/1YWw6Av.png"
                      alt="Prof. Dr. Sameh Ibrahim Hassanien"
                      width={96}
                      height={96}
                      sizes="96px"
                      className="relative w-24 h-24 rounded-full object-cover border-2 border-primary/25 group-hover:border-primary/40 transition-colors duration-300"
                      onError={(e) => {
                        const target = e.target as HTMLImageElement
                        target.style.display = "none"
                        target.nextElementSibling?.classList.remove("hidden")
                      }}
                    />
                    <div className="hidden relative w-24 h-24 rounded-full bg-border border-2 border-primary/25 items-center justify-center text-lg font-bold text-muted-foreground">
                      SH
                    </div>
                  </div>

                  {/* Info */}
                  <div className="flex-1">
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary/10 border border-primary/15 mb-3">
                      <GraduationCap className="w-3 h-3 text-primary" />
                      <span className="text-[11px] font-semibold text-primary uppercase tracking-wider">
                        Project Supervisor
                      </span>
                    </div>
                    <h3 className="text-xl font-bold text-foreground mb-1">
                      Prof. Dr. Sameh Ibrahim Hassanien
                    </h3>
                    <p className="text-sm text-primary/70 font-medium mb-3">
                      Professor @ Nile University
                    </p>
                    <p className="text-sm text-muted-foreground italic leading-relaxed">
                      &ldquo;The future of medicine is in algorithms that understand life at a molecular level.&rdquo;
                    </p>
                  </div>
                </div>
              </motion.div>
            </motion.div>
          </motion.div>
        </div>
      </section>

      {/* ═══════ CTA ═══════ */}
      <section className="py-24">
        <div className="max-w-[1400px] mx-auto px-6">
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            whileInView={{ opacity: 1, scale: 1 }}
            viewport={{ once: true }}
            transition={{ duration: 0.7, ease: EASE_OUT_QUART }}
            className="relative rounded-[2rem] p-14 md:p-20 text-center border border-primary/15 overflow-hidden"
          >
            <div className="absolute inset-0 bg-gradient-to-br from-primary/30/30 via-background/50 to-primary/30/30" />
            <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[700px] h-[350px] bg-primary/10 rounded-full blur-[120px]" />

            <div className="relative">
              <motion.h2
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                className="text-4xl md:text-5xl font-extrabold text-foreground mb-5"
              >
                Ready to accelerate
                <br />
                your research?
              </motion.h2>
              <p className="text-muted-foreground mb-10 max-w-lg mx-auto text-lg">
                Start exploring ChEMBL data, train models, and make predictions with our graphical
                platform.
              </p>
              <MagneticWrap className="inline-block">
                <Link
                  href="/signup"
                  className="group inline-flex items-center gap-2.5 px-10 py-5 rounded-2xl bg-gradient-to-r from-primary to-primary text-foreground font-bold text-lg shadow-[0_8px_40px_var(--primary-glow-40)] hover:shadow-[0_14px_50px_var(--primary-glow-55)] active:translate-y-[2px] transition-all duration-300"
                >
                  Get Started Free
                  <ArrowRight className="w-5 h-5 group-hover:translate-x-1.5 transition-transform" />
                </Link>
              </MagneticWrap>
            </div>
          </motion.div>
        </div>
      </section>
    </div>
  )
}
