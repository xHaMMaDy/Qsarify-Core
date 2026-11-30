"use client"

import { useState, useEffect, useCallback } from "react"
import { useRouter } from "next/navigation"
import Image from "next/image"
import { motion, AnimatePresence } from "framer-motion"
import { User, Building2, GraduationCap, ArrowRight, ArrowLeft, Loader2, Check, Sparkles } from "lucide-react"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Button } from "@/components/ui/button"
import QSARifyLogo from "@/components/shared/QSARifyLogo"

const EASE: [number, number, number, number] = [0.25, 1, 0.5, 1]
const TOTAL_STEPS = 3

const TITLES = ["Mr", "Ms", "Mrs", "Dr", "Prof"]
const ROLES = [
  "PhD Student",
  "Postdoctoral Researcher",
  "Professor / Faculty",
  "Research Scientist",
  "Industry Researcher",
  "Bioinformatician",
  "Medicinal Chemist",
  "Data Scientist",
  "Student (Undergraduate/Masters)",
  "Other",
]

interface OnboardingWizardProps {
  userName?: string | null
  userEmail?: string | null
  userAvatar?: string | null
}

export default function OnboardingWizard({ userName, userEmail, userAvatar }: OnboardingWizardProps) {
  const router = useRouter()
  const [step, setStep] = useState(0)
  const [direction, setDirection] = useState(1)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Step 1: Personal Info
  const [title, setTitle] = useState("")
  const [firstName, setFirstName] = useState("")
  const [lastName, setLastName] = useState("")

  // Step 2: Professional Info
  const [institution, setInstitution] = useState("")
  const [role, setRole] = useState("")

  // Field errors
  const [touched, setTouched] = useState<Record<string, boolean>>({})
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  // Pre-fill from OAuth name if available
  useEffect(() => {
    if (userName) {
      const parts = userName.trim().split(/\s+/)
      if (parts.length >= 2) {
        setFirstName(parts[0])
        setLastName(parts.slice(1).join(" "))
      } else if (parts.length === 1) {
        setFirstName(parts[0])
      }
    }
  }, [userName])

  // Validation
  const validateField = useCallback((field: string, value: string) => {
    switch (field) {
      case "title":
        return !value ? "Title is required" : ""
      case "firstName":
        if (!value) return "First name is required"
        if (value.length < 2) return "Must be at least 2 characters"
        if (!/^[a-zA-Z\s'-]+$/.test(value)) return "Only letters, spaces, hyphens, and apostrophes"
        return ""
      case "lastName":
        if (!value) return "Last name is required"
        if (value.length < 2) return "Must be at least 2 characters"
        if (!/^[a-zA-Z\s'-]+$/.test(value)) return "Only letters, spaces, hyphens, and apostrophes"
        return ""
      case "institution":
        if (!value) return "Institution is required"
        if (value.length < 2) return "Must be at least 2 characters"
        return ""
      case "role":
        return !value ? "Role is required" : ""
      default:
        return ""
    }
  }, [])

  useEffect(() => {
    const errors: Record<string, string> = {}
    if (touched.title) errors.title = validateField("title", title)
    if (touched.firstName) errors.firstName = validateField("firstName", firstName)
    if (touched.lastName) errors.lastName = validateField("lastName", lastName)
    if (touched.institution) errors.institution = validateField("institution", institution)
    if (touched.role) errors.role = validateField("role", role)
    setFieldErrors(errors)
  }, [title, firstName, lastName, institution, role, touched, validateField])

  const markTouched = (field: string) => setTouched(prev => ({ ...prev, [field]: true }))

  const isStep1Valid = title && firstName.length >= 2 && /^[a-zA-Z\s'-]+$/.test(firstName) && lastName.length >= 2 && /^[a-zA-Z\s'-]+$/.test(lastName)
  const isStep2Valid = institution.length >= 2 && role

  const goNext = () => {
    if (step === 0) {
      // Mark step 1 fields as touched for validation display
      setTouched(prev => ({ ...prev, title: true, firstName: true, lastName: true }))
      if (!isStep1Valid) return
    }
    if (step === 1) {
      setTouched(prev => ({ ...prev, institution: true, role: true }))
      if (!isStep2Valid) return
    }
    setDirection(1)
    setStep(prev => Math.min(prev + 1, TOTAL_STEPS - 1))
  }

  const goBack = () => {
    setDirection(-1)
    setStep(prev => Math.max(prev - 1, 0))
  }

  const handleSubmit = async () => {
    setIsSubmitting(true)
    setError(null)

    try {
      // Step 1: Server-side validation + profiles table update
      const res = await fetch("/api/onboarding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          first_name: firstName,
          last_name: lastName,
          institution,
          role,
        }),
      })

      let data: any
      try {
        data = await res.json()
      } catch {
        setError("Server error. Please try again.")
        setIsSubmitting(false)
        return
      }

      if (!res.ok) {
        setError(data.error || "Something went wrong. Please try again.")
        setIsSubmitting(false)
        return
      }

      // Step 2: Update user metadata client-side with a timeout.
      // If it takes longer than 5s, redirect anyway — the profiles
      // table is already updated, and metadata will sync on next login.
      try {
        const { getSupabase } = await import("@/lib/supabase/client")
        const supabase = await getSupabase()
        if (supabase) {
          const sanitized = data.data || {}
          const updatePromise = supabase.auth.updateUser({
            data: {
              title: sanitized.title || title,
              first_name: sanitized.first_name || firstName,
              last_name: sanitized.last_name || lastName,
              full_name: sanitized.full_name || `${firstName} ${lastName}`.trim(),
              institution: sanitized.institution || institution,
              role: sanitized.role || role,
              onboarding_completed: true,
            },
          })
          // Race: updateUser vs 5-second timeout
          await Promise.race([
            updatePromise,
            new Promise(resolve => setTimeout(resolve, 5000)),
          ])
        }
      } catch (e) {
        console.warn("[Onboarding] Client metadata update failed (non-critical):", e)
      }

      // Hard redirect to clear all state
      window.location.href = "/dashboard"
    } catch {
      setError("Network error. Please check your connection and try again.")
      setIsSubmitting(false)
    }
  }

  const slideVariants = {
    enter: (dir: number) => ({
      x: dir > 0 ? 60 : -60,
      opacity: 0,
    }),
    center: {
      x: 0,
      opacity: 1,
      transition: { duration: 0.35, ease: EASE },
    },
    exit: (dir: number) => ({
      x: dir > 0 ? -60 : 60,
      opacity: 0,
      transition: { duration: 0.25, ease: EASE },
    }),
  }

  const fadeUp = {
    hidden: { opacity: 0, y: 12 },
    show: { opacity: 1, y: 0, transition: { duration: 0.4, ease: EASE } },
  }

  const stagger = {
    hidden: {},
    show: { transition: { staggerChildren: 0.06, delayChildren: 0.08 } },
  }

  return (
    <motion.div
      initial="hidden"
      animate="show"
      variants={stagger}
      className="w-full max-w-lg mx-auto"
    >
      <motion.div
        variants={fadeUp}
        className="bg-stone-950/80 backdrop-blur-xl border border-stone-800/50 rounded-2xl p-8 shadow-2xl"
      >
        {/* Logo */}
        <motion.div variants={fadeUp} className="flex justify-center mb-6">
          <QSARifyLogo size="lg" />
        </motion.div>

        {/* Progress Indicator */}
        <motion.div variants={fadeUp} className="flex items-center justify-center gap-2 mb-8">
          {Array.from({ length: TOTAL_STEPS }).map((_, i) => (
            <div key={i} className="flex items-center gap-2">
              <div
                className={`
                  w-8 h-8 rounded-full flex items-center justify-center text-xs font-medium transition-all duration-300
                  ${i < step
                    ? "bg-rose-600 text-white"
                    : i === step
                      ? "bg-rose-600/20 border-2 border-rose-500 text-rose-400"
                      : "bg-stone-800/60 border border-stone-700/50 text-stone-500"
                  }
                `}
              >
                {i < step ? <Check className="w-3.5 h-3.5" /> : i + 1}
              </div>
              {i < TOTAL_STEPS - 1 && (
                <div
                  className={`w-12 h-0.5 rounded-full transition-all duration-500 ${
                    i < step ? "bg-rose-600" : "bg-stone-800/60"
                  }`}
                />
              )}
            </div>
          ))}
        </motion.div>

        {/* Step Content */}
        <div className="min-h-[320px] relative overflow-hidden">
          <AnimatePresence mode="wait" custom={direction}>
            {/* Step 0: Personal Info */}
            {step === 0 && (
              <motion.div
                key="step-0"
                custom={direction}
                variants={slideVariants}
                initial="enter"
                animate="center"
                exit="exit"
                className="space-y-5"
              >
                <div className="space-y-1 mb-6">
                  <h2 className="text-xl font-semibold text-white" style={{ fontFamily: "var(--font-heading)" }}>
                    {userName ? `Welcome, ${userName.split(" ")[0]}` : "Welcome to QSARify"}
                  </h2>
                  <p className="text-sm text-stone-400">
                    Let&apos;s set up your research profile. How should we address you?
                  </p>
                </div>

                {/* Title */}
                <div className="space-y-1.5">
                  <input type="hidden" name="title" value={title} />
                  <Select value={title} onValueChange={(v) => { setTitle(v); markTouched("title") }}>
                    <SelectTrigger
                      className={`bg-stone-900/40 border rounded-xl h-12 text-sm focus:ring-1 focus:ring-rose-500/30 focus:ring-offset-0 ${
                        !title ? "text-stone-500" : "text-white"
                      } ${
                        fieldErrors.title && touched.title ? "border-rose-500/50" : "border-stone-800/50 focus:border-rose-500/40"
                      }`}
                    >
                      <SelectValue placeholder="Select title" />
                    </SelectTrigger>
                    <SelectContent className="bg-stone-900 border-stone-800/60">
                      {TITLES.map((t) => (
                        <SelectItem key={t} value={t} className="text-stone-200 focus:bg-stone-800 focus:text-white">
                          {t}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {fieldErrors.title && touched.title && (
                    <p className="text-rose-400 text-xs pl-1">{fieldErrors.title}</p>
                  )}
                </div>

                {/* Name Fields */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <div className="relative">
                      <User className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-500 pointer-events-none" />
                      <Input
                        placeholder="First name"
                        value={firstName}
                        onChange={(e) => setFirstName(e.target.value)}
                        onBlur={() => markTouched("firstName")}
                        aria-invalid={!!(fieldErrors.firstName && touched.firstName)}
                        className={`bg-stone-900/40 border rounded-xl h-12 text-white placeholder:text-stone-500 pl-11 text-sm focus-visible:ring-1 focus-visible:ring-rose-500/30 focus-visible:ring-offset-0 ${
                          fieldErrors.firstName && touched.firstName
                            ? "border-rose-500/50 focus-visible:border-rose-500/50"
                            : "border-stone-800/50 focus-visible:border-rose-500/40"
                        }`}
                      />
                    </div>
                    {fieldErrors.firstName && touched.firstName && (
                      <p className="text-rose-400 text-xs pl-1">{fieldErrors.firstName}</p>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <div className="relative">
                      <User className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-500 pointer-events-none" />
                      <Input
                        placeholder="Last name"
                        value={lastName}
                        onChange={(e) => setLastName(e.target.value)}
                        onBlur={() => markTouched("lastName")}
                        aria-invalid={!!(fieldErrors.lastName && touched.lastName)}
                        className={`bg-stone-900/40 border rounded-xl h-12 text-white placeholder:text-stone-500 pl-11 text-sm focus-visible:ring-1 focus-visible:ring-rose-500/30 focus-visible:ring-offset-0 ${
                          fieldErrors.lastName && touched.lastName
                            ? "border-rose-500/50 focus-visible:border-rose-500/50"
                            : "border-stone-800/50 focus-visible:border-rose-500/40"
                        }`}
                      />
                    </div>
                    {fieldErrors.lastName && touched.lastName && (
                      <p className="text-rose-400 text-xs pl-1">{fieldErrors.lastName}</p>
                    )}
                  </div>
                </div>
              </motion.div>
            )}

            {/* Step 1: Professional Info */}
            {step === 1 && (
              <motion.div
                key="step-1"
                custom={direction}
                variants={slideVariants}
                initial="enter"
                animate="center"
                exit="exit"
                className="space-y-5"
              >
                <div className="space-y-1 mb-6">
                  <h2 className="text-xl font-semibold text-white" style={{ fontFamily: "var(--font-heading)" }}>
                    Your research background
                  </h2>
                  <p className="text-sm text-stone-400">
                    Help us tailor QSARify to your workflow.
                  </p>
                </div>

                {/* Institution */}
                <div className="space-y-1.5">
                  <div className="relative">
                    <Building2 className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-500 pointer-events-none" />
                    <Input
                      placeholder="Institution or organization"
                      value={institution}
                      onChange={(e) => setInstitution(e.target.value)}
                      onBlur={() => markTouched("institution")}
                      aria-invalid={!!(fieldErrors.institution && touched.institution)}
                      className={`bg-stone-900/40 border rounded-xl h-12 text-white placeholder:text-stone-500 pl-11 text-sm focus-visible:ring-1 focus-visible:ring-rose-500/30 focus-visible:ring-offset-0 ${
                        fieldErrors.institution && touched.institution
                          ? "border-rose-500/50 focus-visible:border-rose-500/50"
                          : "border-stone-800/50 focus-visible:border-rose-500/40"
                      }`}
                    />
                  </div>
                  {fieldErrors.institution && touched.institution && (
                    <p className="text-rose-400 text-xs pl-1">{fieldErrors.institution}</p>
                  )}
                </div>

                {/* Role */}
                <div className="space-y-1.5">
                  <Select value={role} onValueChange={(v) => { setRole(v); markTouched("role") }}>
                    <SelectTrigger
                      className={`bg-stone-900/40 border rounded-xl h-12 text-sm focus:ring-1 focus:ring-rose-500/30 focus:ring-offset-0 ${
                        !role ? "text-stone-500" : "text-white"
                      } ${
                        fieldErrors.role && touched.role ? "border-rose-500/50" : "border-stone-800/50 focus:border-rose-500/40"
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <GraduationCap className="w-4 h-4 text-stone-500 shrink-0" />
                        <SelectValue placeholder="Select your role" />
                      </div>
                    </SelectTrigger>
                    <SelectContent className="bg-stone-900 border-stone-800/60">
                      {ROLES.map((r) => (
                        <SelectItem key={r} value={r} className="text-stone-200 focus:bg-stone-800 focus:text-white">
                          {r}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {fieldErrors.role && touched.role && (
                    <p className="text-rose-400 text-xs pl-1">{fieldErrors.role}</p>
                  )}
                </div>
              </motion.div>
            )}

            {/* Step 2: Confirmation */}
            {step === 2 && (
              <motion.div
                key="step-2"
                custom={direction}
                variants={slideVariants}
                initial="enter"
                animate="center"
                exit="exit"
                className="space-y-6"
              >
                <div className="space-y-1 mb-2">
                  <h2 className="text-xl font-semibold text-white" style={{ fontFamily: "var(--font-heading)" }}>
                    You&apos;re all set
                  </h2>
                  <p className="text-sm text-stone-400">
                    Review your profile before getting started.
                  </p>
                </div>

                <div className="space-y-3">
                  {/* Profile Summary Card */}
                  <div className="bg-stone-900/50 border border-stone-800/40 rounded-xl p-5 space-y-4">
                    <div className="flex items-center gap-4">
                      {userAvatar ? (
                        <Image
                          src={userAvatar}
                          alt=""
                          width={48}
                          height={48}
                          unoptimized
                          className="w-12 h-12 rounded-full border-2 border-stone-700/50 object-cover"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-full bg-rose-600/20 border border-rose-500/30 flex items-center justify-center">
                          <User className="w-5 h-5 text-rose-400" />
                        </div>
                      )}
                      <div>
                        <p className="text-white font-medium">
                          {title} {firstName} {lastName}
                        </p>
                        <p className="text-stone-400 text-sm">{userEmail}</p>
                      </div>
                    </div>

                    <div className="h-px bg-stone-800/60" />

                    <div className="grid grid-cols-2 gap-4 text-sm">
                      <div>
                        <p className="text-stone-500 text-xs uppercase tracking-wider mb-1">Role</p>
                        <p className="text-stone-200">{role}</p>
                      </div>
                      <div>
                        <p className="text-stone-500 text-xs uppercase tracking-wider mb-1">Institution</p>
                        <p className="text-stone-200">{institution}</p>
                      </div>
                    </div>
                  </div>
                </div>

                {error && (
                  <div className="flex items-center gap-2 bg-rose-500/10 border border-rose-500/30 text-rose-300 px-4 py-3 rounded-xl text-sm">
                    <span>⚠️</span>
                    <span>{error}</span>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Navigation Buttons */}
        <motion.div variants={fadeUp} className="flex items-center gap-3 mt-6">
          {step > 0 && step < TOTAL_STEPS && (
            <Button
              type="button"
              onClick={goBack}
              className="h-12 px-5 rounded-xl bg-stone-800/60 border border-stone-700/50 text-stone-300 hover:bg-stone-800 hover:text-white transition-all duration-200"
            >
              <ArrowLeft className="w-4 h-4 mr-2" />
              Back
            </Button>
          )}

          <div className="flex-1" />

          {step < TOTAL_STEPS - 1 && (
            <Button
              type="button"
              onClick={goNext}
              className="h-12 px-6 rounded-xl bg-gradient-to-r from-rose-600 to-red-500 text-white border-0 hover:shadow-[0_4px_24px_rgba(225,29,72,0.35)] hover:brightness-110 active:scale-[0.98] transition-all duration-300"
            >
              Continue
              <ArrowRight className="w-4 h-4 ml-2" />
            </Button>
          )}

          {step === TOTAL_STEPS - 1 && (
            <Button
              type="button"
              onClick={handleSubmit}
              disabled={isSubmitting}
              className={`h-12 px-6 rounded-xl transition-all duration-300 ${
                isSubmitting
                  ? "bg-stone-800 border border-stone-700 text-stone-500 cursor-not-allowed"
                  : "bg-gradient-to-r from-rose-600 to-red-500 text-white border-0 hover:shadow-[0_4px_24px_rgba(225,29,72,0.35)] hover:brightness-110 active:scale-[0.98]"
              }`}
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Setting up…
                </>
              ) : (
                <span className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4" />
                  Start exploring
                </span>
              )}
            </Button>
          )}
        </motion.div>

        {/* Step Labels */}
        <motion.div variants={fadeUp} className="flex justify-center mt-6">
          <p className="text-xs text-stone-600">
            Step {step + 1} of {TOTAL_STEPS} — {["Personal info", "Research background", "Review & confirm"][step]}
          </p>
        </motion.div>
      </motion.div>
    </motion.div>
  )
}
