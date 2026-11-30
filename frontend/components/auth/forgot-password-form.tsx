"use client"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Loader2, Mail, ArrowLeft, ArrowRight } from "lucide-react"
import { motion } from "framer-motion"
import Link from "next/link"
import { useState, useEffect } from "react"
import { requestPasswordReset } from "@/lib/actions"

const EASE: [number, number, number, number] = [0.25, 1, 0.5, 1]

function SubmitButton({ isSubmitting }: { isSubmitting?: boolean }) {
  return (
    <Button
      type="submit"
      disabled={isSubmitting}
      className={`w-full font-medium rounded-xl h-12 text-sm transition-all duration-300 active:scale-[0.98] ${
        isSubmitting
          ? "bg-stone-800 border border-stone-700 text-stone-500 cursor-not-allowed"
          : "bg-gradient-to-r from-rose-600 to-red-500 text-white border-0 hover:shadow-[0_4px_24px_rgba(225,29,72,0.35)]"
      }`}
    >
      {isSubmitting ? (
        <>
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Sending reset link...
        </>
      ) : (
        <span className="flex items-center justify-center gap-2">
          Send reset link
          <ArrowRight className="w-4 h-4" />
        </span>
      )}
    </Button>
  )
}

export default function ForgotPasswordForm() {
  const [state, setState] = useState<{ success?: string; error?: string } | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [emailSent, setEmailSent] = useState(false)

  useEffect(() => {
    if (state?.success && !emailSent) {
      setEmailSent(true)
    }
  }, [state?.success, emailSent])

  const stagger = {
    hidden: {},
    show: { transition: { staggerChildren: 0.06, delayChildren: 0.1 } },
  }
  const fadeUp = {
    hidden: { opacity: 0, y: 12 },
    show: { opacity: 1, y: 0, transition: { duration: 0.4, ease: EASE } },
  }

  return (
    <motion.div
      initial="hidden"
      animate="show"
      variants={stagger}
      className="w-full max-w-md mx-auto"
    >
      <motion.div
        variants={fadeUp}
        className="bg-stone-950/80 backdrop-blur-xl border border-stone-800/50 rounded-2xl p-8 shadow-2xl"
      >
        {/* Back link */}
        <motion.div variants={fadeUp} className="flex items-center justify-center mb-8">
          <Link
            href="/login"
            className="flex items-center gap-2 text-stone-400 hover:text-white transition-colors duration-200"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="text-sm">Back to Sign In</span>
          </Link>
        </motion.div>

        {emailSent ? (
          <motion.div
            initial="hidden"
            animate="show"
            variants={stagger}
            className="flex flex-col items-center justify-center text-center space-y-6 py-8"
          >
            <motion.div variants={fadeUp} className="w-16 h-16 bg-rose-500/10 rounded-full flex items-center justify-center border border-rose-500/30">
              <Mail className="w-8 h-8 text-rose-400" />
            </motion.div>
            <motion.div variants={fadeUp} className="space-y-3">
              <h1 className="text-2xl font-semibold text-white" style={{ fontFamily: "var(--font-heading)" }}>
                Check your email
              </h1>
              <p className="text-stone-400 text-sm leading-relaxed">
                We've sent a password reset link to your email address. Please check your inbox and follow the instructions.
              </p>
            </motion.div>
            <motion.div variants={fadeUp} className="space-y-3 w-full">
              <Link
                href="/login"
                className="flex items-center justify-center w-full bg-gradient-to-r from-rose-600 to-red-500 text-white font-medium rounded-xl h-12 text-sm transition-all duration-300 hover:shadow-[0_4px_24px_rgba(225,29,72,0.35)] active:scale-[0.98]"
              >
                Back to Sign In
              </Link>
              <button
                onClick={() => setEmailSent(false)}
                className="w-full text-stone-500 hover:text-white text-sm transition-colors duration-200"
              >
                Didn't receive the email? Try again
              </button>
            </motion.div>
          </motion.div>
        ) : (
          <>
            <motion.div variants={fadeUp}>
              <h1 className="text-2xl font-semibold text-white mb-2" style={{ fontFamily: "var(--font-heading)" }}>
                Forgot password?
              </h1>
              <p className="text-stone-400 text-sm mb-8 leading-relaxed">
                No worries! Enter your email and we'll send you a reset link.
              </p>
            </motion.div>

            <form onSubmit={async (e) => {
              e.preventDefault()
              setIsSubmitting(true)
              try {
                const formData = new FormData(e.currentTarget)
                const result = await requestPasswordReset(null, formData)
                setState(result)
              } catch (error) {
                setState({ error: "An error occurred while sending the reset email" })
              } finally {
                setIsSubmitting(false)
              }
            }} className="flex flex-col gap-5">
              {state?.error && (
                <motion.div variants={fadeUp} className="flex items-center gap-2 bg-rose-500/10 border border-rose-500/30 text-rose-300 px-4 py-3 rounded-xl text-sm">
                  <span>⚠️</span>
                  <span>{state.error}</span>
                </motion.div>
              )}

              <motion.div variants={fadeUp}>
                <div className="relative">
                  <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-500 pointer-events-none" />
                  <Input
                    id="email"
                    name="email"
                    type="email"
                    placeholder="Enter your email address"
                    required
                    aria-invalid={!!state?.error}
                    aria-describedby={state?.error ? "forgot-email-error" : undefined}
                    className="bg-stone-900/40 border border-stone-800/50 rounded-xl h-12 text-white placeholder:text-stone-500 pl-11 text-sm focus-visible:ring-1 focus-visible:ring-rose-500/30 focus-visible:ring-offset-0 focus-visible:border-rose-500/40"
                  />
                </div>
              </motion.div>

              <motion.div variants={fadeUp}>
                <SubmitButton isSubmitting={isSubmitting} />
              </motion.div>

              <motion.p variants={fadeUp} className="text-center text-stone-500 text-sm pt-2">
                Remember your password?{" "}
                <Link href="/login" className="text-white hover:text-rose-400 transition-colors underline underline-offset-4 decoration-stone-700 hover:decoration-rose-400">
                  Sign in
                </Link>
              </motion.p>
            </form>
          </>
        )}
      </motion.div>
    </motion.div>
  )
}
