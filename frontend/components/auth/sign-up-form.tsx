"use client"

import { useFormStatus } from "react-dom"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Loader2, Mail, Github, Eye, EyeOff, Check, User, ArrowRight } from "lucide-react"
import QSARifyLogo from "@/components/shared/QSARifyLogo"
import Link from "next/link"
import { useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import { motion } from "framer-motion"
import { signUp, signInWithGoogle, signInWithGitHub } from "@/lib/actions"
import { validatePasswordStrength, getPasswordStrengthLabel, getPasswordStrengthColor, getPasswordStrengthBarColor, type PasswordStrength } from "@/lib/utils/password-validation"

const EASE: [number, number, number, number] = [0.25, 1, 0.5, 1]

function SubmitButton({ disabled, isSubmitting }: { disabled?: boolean; isSubmitting?: boolean }) {
  const isDisabled = isSubmitting || disabled

  return (
    <Button
      type="submit"
      disabled={isDisabled}
      className={`w-full font-medium rounded-xl h-12 text-sm transition-all duration-300 ${
        isDisabled
          ? "bg-stone-800 border border-stone-700 text-stone-500 cursor-not-allowed"
          : "bg-gradient-to-r from-rose-600 to-red-500 text-white border-0 hover:shadow-[0_4px_24px_rgba(225,29,72,0.35)] hover:brightness-110 active:scale-[0.98]"
      }`}
    >
      {isSubmitting ? (
        <>
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Creating account…
        </>
      ) : (
        <span className="flex items-center gap-2">
          Create an account
          <ArrowRight className="w-4 h-4" />
        </span>
      )}
    </Button>
  )
}

export default function SignUpForm() {
  const router = useRouter()
  const [state, setState] = useState<{ success?: string; error?: string } | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [password, setPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [passwordStrength, setPasswordStrength] = useState<PasswordStrength | null>(null)
  const [passwordsMatch, setPasswordsMatch] = useState(true)
  
  // Form field states
  const [title, setTitle] = useState("")
  const [firstName, setFirstName] = useState("")
  const [lastName, setLastName] = useState("")
  const [email, setEmail] = useState("")
  
  // Error states
  const [titleError, setTitleError] = useState("")
  const [firstNameError, setFirstNameError] = useState("")
  const [lastNameError, setLastNameError] = useState("")
  const [emailError, setEmailError] = useState("")
  const [passwordError, setPasswordError] = useState("")
  const [confirmPasswordError, setConfirmPasswordError] = useState("")
  
  // Touched states
  const [touched, setTouched] = useState({
    title: false,
    firstName: false,
    lastName: false,
    email: false,
    password: false,
    confirmPassword: false
  })



  useEffect(() => {
    if (password) {
      setPasswordStrength(validatePasswordStrength(password))
    } else {
      setPasswordStrength(null)
    }
  }, [password])

  useEffect(() => {
    if (confirmPassword) {
      setPasswordsMatch(password === confirmPassword)
    } else {
      setPasswordsMatch(true)
    }
  }, [password, confirmPassword])

  // Validation effects
  useEffect(() => {
    if (touched.title && !title) {
      setTitleError("Title is required")
    } else {
      setTitleError("")
    }
  }, [title, touched.title])

  useEffect(() => {
    if (touched.firstName && firstName) {
      if (firstName.length < 2) {
        setFirstNameError("First name must be at least 2 characters")
      } else if (!/^[a-zA-Z\s]+$/.test(firstName)) {
        setFirstNameError("First name can only contain letters and spaces")
      } else {
        setFirstNameError("")
      }
    } else if (touched.firstName && !firstName) {
      setFirstNameError("First name is required")
    }
  }, [firstName, touched.firstName])

  useEffect(() => {
    if (touched.lastName && lastName) {
      if (lastName.length < 2) {
        setLastNameError("Last name must be at least 2 characters")
      } else if (!/^[a-zA-Z\s]+$/.test(lastName)) {
        setLastNameError("Last name can only contain letters and spaces")
      } else {
        setLastNameError("")
      }
    } else if (touched.lastName && !lastName) {
      setLastNameError("Last name is required")
    }
  }, [lastName, touched.lastName])

  useEffect(() => {
    if (touched.email && email) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
      if (!emailRegex.test(email)) {
        setEmailError("Please enter a valid email address")
      } else {
        setEmailError("")
      }
    } else if (touched.email && !email) {
      setEmailError("Email is required")
    }
  }, [email, touched.email])

  useEffect(() => {
    if (touched.password && password) {
      if (password.length < 8) {
        setPasswordError("Password must be at least 8 characters")
      } else if (passwordStrength && passwordStrength.score < 2) {
        setPasswordError("Password is too weak. Please use a stronger password")
      } else {
        setPasswordError("")
      }
    } else if (touched.password && !password) {
      setPasswordError("Password is required")
    }
  }, [password, passwordStrength, touched.password])

  useEffect(() => {
    if (touched.confirmPassword && confirmPassword) {
      if (!passwordsMatch) {
        setConfirmPasswordError("Passwords do not match")
      } else {
        setConfirmPasswordError("")
      }
    } else if (touched.confirmPassword && !confirmPassword) {
      setConfirmPasswordError("Please confirm your password")
    }
  }, [confirmPassword, passwordsMatch, touched.confirmPassword])

  const stagger = {
    hidden: {},
    show: { transition: { staggerChildren: 0.05, delayChildren: 0.1 } },
  }
  const fadeUp = {
    hidden: { opacity: 0, y: 12 },
    show: { opacity: 1, y: 0, transition: { duration: 0.4, ease: EASE } },
  }

  // Hidden input to submit title value since shadcn Select doesn't use native <select>
  const termsChecked = typeof document !== "undefined"
    ? (document.getElementById("terms") as HTMLInputElement)?.checked
    : false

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
        {/* Logo */}
        <motion.div variants={fadeUp} className="flex justify-center mb-6">
          <QSARifyLogo size="lg" />
        </motion.div>

        {/* Tab toggle */}
        <div className="flex items-center justify-center mb-8">
          <div className="flex bg-stone-900/60 rounded-full p-1 border border-stone-800/40">
            <span className="px-5 py-2 rounded-full text-sm font-medium bg-stone-800 text-white">
              Sign up
            </span>
            <Link
              href="/login"
              className="px-5 py-2 rounded-full text-sm font-medium text-stone-400 hover:text-stone-200 transition-colors duration-200"
            >
              Sign in
            </Link>
          </div>
        </div>

        <motion.div variants={fadeUp}>
          <h1 className="text-2xl font-semibold text-white" style={{ fontFamily: "var(--font-heading)" }}>
            Create an account
          </h1>
          <p className="text-sm text-stone-400 mt-1 mb-8">
            Set up your profile to save models and track experiments.
          </p>
        </motion.div>

        <form onSubmit={async (e) => {
          e.preventDefault()
          setIsSubmitting(true)
          try {
            const formData = new FormData(e.currentTarget)
            const result = await signUp(null, formData)
            setState(result)
            if (result?.success) {
              const emailField = formData.get("email")?.toString() || ""
              const target = `/verify-email-code${emailField ? `?email=${encodeURIComponent(emailField)}` : ""}`
              router.push(target)
            }
          } catch (error) {
            setState({ error: "Sign-up failed. Confirm your details, then retry with a stable network connection." })
          } finally {
            setIsSubmitting(false)
          }
        }} className="flex flex-col gap-5">
          {/* Alerts */}
          {state?.error && (
            <motion.div variants={fadeUp} className="flex items-center gap-2 bg-rose-500/10 border border-rose-500/30 text-rose-300 px-4 py-3 rounded-xl text-sm">
              <span>⚠️</span>
              <span>{state.error}</span>
            </motion.div>
          )}
          {state?.success && (
            <motion.div variants={fadeUp} className="flex items-center gap-2 bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 px-4 py-3 rounded-xl text-sm">
              <Check className="w-4 h-4" />
              <span>{state.success}</span>
            </motion.div>
          )}

          {/* Title select */}
          <motion.div variants={fadeUp} className="space-y-1.5">
            <input type="hidden" name="title" value={title} />
            <Select value={title} onValueChange={(v) => { setTitle(v); setTouched((p) => ({ ...p, title: true })) }}>
              <SelectTrigger
                className={`bg-stone-900/40 border rounded-xl h-12 text-sm focus:ring-1 focus:ring-rose-500/30 focus:ring-offset-0 ${
                  !title ? "text-stone-500" : "text-white"
                } ${
                  titleError && touched.title
                    ? "border-rose-500/50"
                    : "border-stone-800/50 focus:border-rose-500/40"
                }`}
              >
                <SelectValue placeholder="Select title" />
              </SelectTrigger>
              <SelectContent className="bg-stone-900 border-stone-800/60">
                {["Mr", "Ms", "Mrs", "Dr", "Prof"].map((t) => (
                  <SelectItem key={t} value={t} className="text-stone-200 focus:bg-stone-800 focus:text-white">
                    {t}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {titleError && touched.title && (
              <p className="text-rose-400 text-xs pl-1">{titleError}</p>
            )}
          </motion.div>

          {/* Name fields */}
          <motion.div variants={fadeUp} className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <div className="relative">
                <User className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-500 pointer-events-none" />
                <Input
                  id="firstName"
                  name="firstName"
                  type="text"
                  placeholder="First name"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  onBlur={() => setTouched((p) => ({ ...p, firstName: true }))}
                  required
                  aria-invalid={!!(firstNameError && touched.firstName)}
                  aria-describedby={firstNameError && touched.firstName ? "firstName-error" : undefined}
                  className={`bg-stone-900/40 border rounded-xl h-12 text-white placeholder:text-stone-500 pl-11 text-sm focus-visible:ring-1 focus-visible:ring-rose-500/30 focus-visible:ring-offset-0 ${
                    firstNameError && touched.firstName
                      ? "border-rose-500/50 focus-visible:border-rose-500/50"
                      : "border-stone-800/50 focus-visible:border-rose-500/40"
                  }`}
                />
              </div>
              {firstNameError && touched.firstName && (
                <p id="firstName-error" className="text-rose-400 text-xs pl-1">{firstNameError}</p>
              )}
            </div>
            <div className="space-y-1.5">
              <div className="relative">
                <User className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-500 pointer-events-none" />
                <Input
                  id="lastName"
                  name="lastName"
                  type="text"
                  placeholder="Last name"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  onBlur={() => setTouched((p) => ({ ...p, lastName: true }))}
                  required
                  aria-invalid={!!(lastNameError && touched.lastName)}
                  aria-describedby={lastNameError && touched.lastName ? "lastName-error" : undefined}
                  className={`bg-stone-900/40 border rounded-xl h-12 text-white placeholder:text-stone-500 pl-11 text-sm focus-visible:ring-1 focus-visible:ring-rose-500/30 focus-visible:ring-offset-0 ${
                    lastNameError && touched.lastName
                      ? "border-rose-500/50 focus-visible:border-rose-500/50"
                      : "border-stone-800/50 focus-visible:border-rose-500/40"
                  }`}
                />
              </div>
              {lastNameError && touched.lastName && (
                <p id="lastName-error" className="text-rose-400 text-xs pl-1">{lastNameError}</p>
              )}
            </div>
          </motion.div>

          {/* Email */}
          <motion.div variants={fadeUp} className="space-y-1.5">
            <div className="relative">
              <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-500 pointer-events-none" />
              <Input
                id="email"
                name="email"
                type="email"
                placeholder="Enter your email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                onBlur={() => setTouched((p) => ({ ...p, email: true }))}
                required
                aria-invalid={!!(emailError && touched.email)}
                aria-describedby={emailError && touched.email ? "email-error" : undefined}
                className={`bg-stone-900/40 border rounded-xl h-12 text-white placeholder:text-stone-500 pl-11 text-sm focus-visible:ring-1 focus-visible:ring-rose-500/30 focus-visible:ring-offset-0 ${
                  emailError && touched.email
                    ? "border-rose-500/50 focus-visible:border-rose-500/50"
                    : "border-stone-800/50 focus-visible:border-rose-500/40"
                }`}
              />
            </div>
            {emailError && touched.email && (
              <p id="email-error" className="text-rose-400 text-xs pl-1">{emailError}</p>
            )}
          </motion.div>

          {/* Password */}
          <motion.div variants={fadeUp} className="space-y-1.5">
            <div className="relative">
              <Input
                id="password"
                name="password"
                type={showPassword ? "text" : "password"}
                placeholder="Create a password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onBlur={() => setTouched((p) => ({ ...p, password: true }))}
                required
                aria-invalid={!!(passwordError && touched.password)}
                aria-describedby={passwordError && touched.password ? "password-error" : undefined}
                className={`bg-stone-900/40 border rounded-xl h-12 text-white placeholder:text-stone-500 pr-11 text-sm focus-visible:ring-1 focus-visible:ring-rose-500/30 focus-visible:ring-offset-0 ${
                  passwordError && touched.password
                    ? "border-rose-500/50 focus-visible:border-rose-500/50"
                    : "border-stone-800/50 focus-visible:border-rose-500/40"
                }`}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-4 top-1/2 -translate-y-1/2 text-stone-500 hover:text-stone-300 transition-colors"
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            {passwordError && touched.password && (
              <p id="password-error" className="text-rose-400 text-xs pl-1">{passwordError}</p>
            )}
            {password && passwordStrength && (
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between">
                  <span className="text-stone-500 text-xs">Password strength</span>
                  <span className={`text-xs font-medium ${getPasswordStrengthColor(passwordStrength.score)}`}>
                    {getPasswordStrengthLabel(passwordStrength.score)}
                  </span>
                </div>
                <div className="w-full bg-stone-800/60 rounded-full h-1.5">
                  <div
                    className={`h-1.5 rounded-full transition-all duration-300 ${getPasswordStrengthBarColor(passwordStrength.score)}`}
                    style={{ width: `${(passwordStrength.score / 4) * 100}%` }}
                  />
                </div>
                {passwordStrength.feedback.length > 0 && (
                  <ul className="text-xs text-stone-500 space-y-0.5 pl-1">
                    {passwordStrength.feedback.map((item, i) => (
                      <li key={i} className="flex items-center gap-1.5">
                        <span className="w-1 h-1 rounded-full bg-stone-600 inline-block" />
                        {item}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </motion.div>

          {/* Confirm password */}
          <motion.div variants={fadeUp} className="space-y-1.5">
            <div className="relative">
              <Input
                id="confirmPassword"
                name="confirmPassword"
                type={showConfirmPassword ? "text" : "password"}
                placeholder="Confirm your password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                onBlur={() => setTouched((p) => ({ ...p, confirmPassword: true }))}
                required
                aria-invalid={!!(confirmPasswordError && touched.confirmPassword)}
                aria-describedby={confirmPasswordError && touched.confirmPassword ? "confirmPassword-error" : undefined}
                className={`bg-stone-900/40 border rounded-xl h-12 text-white placeholder:text-stone-500 pr-11 text-sm focus-visible:ring-1 focus-visible:ring-rose-500/30 focus-visible:ring-offset-0 ${
                  confirmPasswordError && touched.confirmPassword
                    ? "border-rose-500/50 focus-visible:border-rose-500/50"
                    : "border-stone-800/50 focus-visible:border-rose-500/40"
                }`}
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                className="absolute right-4 top-1/2 -translate-y-1/2 text-stone-500 hover:text-stone-300 transition-colors"
                aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"}
              >
                {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            {confirmPasswordError && touched.confirmPassword && (
              <p id="confirmPassword-error" className="text-rose-400 text-xs pl-1">{confirmPasswordError}</p>
            )}
          </motion.div>

          {/* Terms checkbox */}
          <motion.div variants={fadeUp} className="flex items-start gap-3 pt-1">
            <Checkbox
              id="terms"
              name="terms"
              required
              className="mt-0.5 border-stone-700 data-[state=checked]:bg-rose-600 data-[state=checked]:border-rose-600"
            />
            <label htmlFor="terms" className="text-sm text-stone-400 leading-relaxed">
              I agree to the{" "}
              <Link href="/terms" className="text-white hover:text-rose-400 transition-colors underline underline-offset-4 decoration-stone-700 hover:decoration-rose-400">
                Terms of Service
              </Link>{" "}
              and{" "}
              <Link href="/privacy" className="text-white hover:text-rose-400 transition-colors underline underline-offset-4 decoration-stone-700 hover:decoration-rose-400">
                Privacy Policy
              </Link>
            </label>
          </motion.div>

          {/* Submit */}
          <motion.div variants={fadeUp}>
            <SubmitButton
              disabled={
                !!titleError || !!firstNameError || !!lastNameError || !!emailError || !!passwordError || !!confirmPasswordError ||
                !title || !firstName || !lastName || !email || !password || !confirmPassword
              }
              isSubmitting={isSubmitting}
            />
          </motion.div>

          {/* Divider */}
          <motion.div variants={fadeUp} className="flex items-center gap-4 my-1">
            <div className="flex-1 h-px bg-stone-800/60" />
            <span className="text-stone-500 text-[11px] font-medium tracking-widest uppercase">or sign up with</span>
            <div className="flex-1 h-px bg-stone-800/60" />
          </motion.div>

          {/* OAuth */}
          <motion.div variants={fadeUp} className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={async () => {
                try { await signInWithGoogle() } catch (e) { console.error("Google OAuth error:", e) }
              }}
              className="bg-stone-900/40 border border-stone-800/50 rounded-xl h-12 flex items-center justify-center hover:bg-stone-800/60 hover:border-stone-700/60 transition-all duration-200 active:scale-[0.97]"
              aria-label="Sign up with Google"
            >
              <svg className="w-5 h-5" viewBox="0 0 24 24">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
              </svg>
            </button>
            <button
              type="button"
              onClick={async () => {
                try { await signInWithGitHub() } catch (e) { console.error("GitHub OAuth error:", e) }
              }}
              className="bg-stone-900/40 border border-stone-800/50 rounded-xl h-12 flex items-center justify-center hover:bg-stone-800/60 hover:border-stone-700/60 transition-all duration-200 active:scale-[0.97]"
              aria-label="Sign up with GitHub"
            >
              <Github className="w-5 h-5 text-white" />
            </button>
          </motion.div>

          {/* Footer link */}
          <motion.p variants={fadeUp} className="text-center text-stone-500 text-sm pt-2">
            Already have an account?{" "}
            <Link href="/login" className="text-white hover:text-rose-400 transition-colors underline underline-offset-4 decoration-stone-700 hover:decoration-rose-400">
              Sign in
            </Link>
          </motion.p>
        </form>
      </motion.div>
    </motion.div>
  )
}
