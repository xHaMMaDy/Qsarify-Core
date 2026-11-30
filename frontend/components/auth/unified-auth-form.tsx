"use client"

import { useState, useEffect } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { useFormState, useFormStatus } from "react-dom"
import { motion, AnimatePresence } from "framer-motion"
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
import { Loader2, Mail, Github, Eye, EyeOff, User, ArrowRight } from "lucide-react"
import QSARifyLogo from "@/components/shared/QSARifyLogo"
import Link from "next/link"
import { signIn, signUp } from "@/lib/actions"
import { openOAuthPopup, type OAuthProvider } from "@/lib/utils/oauth-popup"
import {
  validatePasswordStrength,
  getPasswordStrengthLabel,
  getPasswordStrengthColor,
  getPasswordStrengthBarColor,
  type PasswordStrength,
} from "@/lib/utils/password-validation"

const EASE: [number, number, number, number] = [0.25, 1, 0.5, 1]

type AuthMode = "signin" | "signup"

/* ── Sign-in submit button (needs useFormStatus inside <form action={}>) ── */
function SigninSubmitButton({ disabled, isOnline }: { disabled?: boolean; isOnline?: boolean }) {
  const { pending } = useFormStatus()
  const isDisabled = pending || disabled || !isOnline

  return (
    <Button
      type="submit"
      disabled={isDisabled}
      className={`w-full font-medium rounded-xl h-11 text-sm transition-all duration-300 ${
        isDisabled
          ? "bg-stone-800 border border-stone-700 text-stone-500 cursor-not-allowed"
          : "bg-gradient-to-r from-rose-600 to-red-500 text-white border-0 hover:shadow-[0_4px_24px_rgba(225,29,72,0.35)] hover:brightness-110 active:scale-[0.98]"
      }`}
    >
      {!isOnline ? (
        "Offline — check connection"
      ) : pending ? (
        <>
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Signing in…
        </>
      ) : (
        <span className="flex items-center gap-2">
          Sign in
          <ArrowRight className="w-4 h-4" />
        </span>
      )}
    </Button>
  )
}

export default function UnifiedAuthForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const initialMode: AuthMode = searchParams.get("mode") === "signup" ? "signup" : "signin"

  const [mode, setMode] = useState<AuthMode>(initialMode)
  const [direction, setDirection] = useState(0)

  /* ── Shared state ── */
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [showPassword, setShowPassword] = useState(false)
  const [oauthLoading, setOauthLoading] = useState<OAuthProvider | null>(null)
  const [isOnline, setIsOnline] = useState(true)
  const [emailError, setEmailError] = useState("")
  const [passwordError, setPasswordError] = useState("")
  const [touchedEmail, setTouchedEmail] = useState(false)
  const [touchedPassword, setTouchedPassword] = useState(false)

  /* ── Sign-in state ── */
  const [signinError, setSigninError] = useState("")
  const [serverState, formAction] = useFormState(signIn as any, null)

  /* ── Sign-up state ── */
  const [signupState, setSignupState] = useState<{ success?: string; error?: string } | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [title, setTitle] = useState("")
  const [firstName, setFirstName] = useState("")
  const [lastName, setLastName] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [passwordStrength, setPasswordStrength] = useState<PasswordStrength | null>(null)
  const [titleError, setTitleError] = useState("")
  const [firstNameError, setFirstNameError] = useState("")
  const [lastNameError, setLastNameError] = useState("")
  const [confirmPasswordError, setConfirmPasswordError] = useState("")
  const [touchedTitle, setTouchedTitle] = useState(false)
  const [touchedFirstName, setTouchedFirstName] = useState(false)
  const [touchedLastName, setTouchedLastName] = useState(false)
  const [touchedConfirmPassword, setTouchedConfirmPassword] = useState(false)

  /* ── Online / offline ── */
  useEffect(() => {
    setIsOnline(navigator.onLine)
    const on = () => { setIsOnline(true); setSigninError("") }
    const off = () => setIsOnline(false)
    window.addEventListener("online", on)
    window.addEventListener("offline", off)
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off) }
  }, [])

  /* ── Email validation ── */
  useEffect(() => {
    if (touchedEmail && email) {
      setEmailError(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? "" : "Please enter a valid email address")
    } else if (touchedEmail) {
      setEmailError("Email is required")
    }
  }, [email, touchedEmail])

  /* ── Password validation (different rules per mode) ── */
  useEffect(() => {
    if (mode === "signin") {
      if (touchedPassword && password) {
        setPasswordError(password.length < 6 ? "Password must be at least 6 characters" : "")
      } else if (touchedPassword) {
        setPasswordError("Password is required")
      }
    } else {
      if (touchedPassword && password) {
        if (password.length < 8) setPasswordError("Password must be at least 8 characters")
        else if (passwordStrength && passwordStrength.score < 2) setPasswordError("Password is too weak")
        else setPasswordError("")
      } else if (touchedPassword) {
        setPasswordError("Password is required")
      }
    }
  }, [password, touchedPassword, mode, passwordStrength])

  /* ── Password strength ── */
  useEffect(() => {
    setPasswordStrength(password ? validatePasswordStrength(password) : null)
  }, [password])

  /* ── Confirm password ── */
  useEffect(() => {
    if (touchedConfirmPassword && confirmPassword) {
      setConfirmPasswordError(password !== confirmPassword ? "Passwords do not match" : "")
    } else if (touchedConfirmPassword) {
      setConfirmPasswordError("Please confirm your password")
    }
  }, [confirmPassword, password, touchedConfirmPassword])

  /* ── Name validations ── */
  useEffect(() => {
    if (touchedTitle && !title) setTitleError("Title is required")
    else setTitleError("")
  }, [title, touchedTitle])

  useEffect(() => {
    if (touchedFirstName && firstName) {
      if (firstName.length < 2) setFirstNameError("At least 2 characters")
      else if (!/^[a-zA-Z\s]+$/.test(firstName)) setFirstNameError("Letters only")
      else setFirstNameError("")
    } else if (touchedFirstName) setFirstNameError("Required")
  }, [firstName, touchedFirstName])

  useEffect(() => {
    if (touchedLastName && lastName) {
      if (lastName.length < 2) setLastNameError("At least 2 characters")
      else if (!/^[a-zA-Z\s]+$/.test(lastName)) setLastNameError("Letters only")
      else setLastNameError("")
    } else if (touchedLastName) setLastNameError("Required")
  }, [lastName, touchedLastName])

  /* ── Bridge server state → signinError ── */
  useEffect(() => {
    const err = (serverState as { error?: string } | null)?.error
    if (err) setSigninError("Sign-in failed. Verify email/password and try again.")
  }, [serverState])

  /* ── Switch mode ── */
  const switchMode = (newMode: AuthMode) => {
    if (newMode === mode) return
    // Sign up tab is on the LEFT, Sign in tab is on the RIGHT
    // Going to signup → content slides in from left (direction = -1)
    // Going to signin → content slides in from right (direction = 1)
    setDirection(newMode === "signup" ? -1 : 1)
    setMode(newMode)
    window.history.replaceState({}, "", `/auth${newMode === "signup" ? "?mode=signup" : ""}`)
    setSigninError("")
    setSignupState(null)
    setTouchedPassword(false)
    setPasswordError("")
  }

  /* ── OAuth ── */
  const handleOAuth = async (provider: OAuthProvider) => {
    setOauthLoading(provider)
    setSigninError("")
    setSignupState(null)
    const result = await openOAuthPopup(provider)
    if (result.success) {
      window.location.href = result.redirectTo || "/dashboard"
    } else if (result.error !== "Authentication window was closed") {
      if (mode === "signin") setSigninError(result.error || `${provider} sign-in failed`)
      else setSignupState({ error: result.error || `${provider} sign-up failed` })
    }
    setOauthLoading(null)
  }

  /* ── Signup submit ── */
  const handleSignup = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setIsSubmitting(true)
    try {
      const formData = new FormData(e.currentTarget)
      const result = await signUp(null, formData)
      setSignupState(result)
      if (result?.success) {
        const emailField = formData.get("email")?.toString() || ""
        router.push(`/verify-email-code${emailField ? `?email=${encodeURIComponent(emailField)}` : ""}`)
      }
    } catch {
      setSignupState({ error: "Sign-up failed. Please retry." })
    } finally {
      setIsSubmitting(false)
    }
  }

  /* ── Animation ── */
  const slideVariants = {
    enter: (dir: number) => ({
      x: dir === 0 ? 0 : dir * 250,
      opacity: 0,
    }),
    center: { x: 0, opacity: 1 },
    exit: (dir: number) => ({
      x: dir === 0 ? 0 : dir * -250,
      opacity: 0,
    }),
  }

  const isSignin = mode === "signin"
  const signinDisabled = !!emailError || !!passwordError || !email || !password
  const signupDisabled =
    !!titleError || !!firstNameError || !!lastNameError || !!emailError ||
    !!passwordError || !!confirmPasswordError ||
    !title || !firstName || !lastName || !email || !password || !confirmPassword

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: EASE }}
      className="w-full max-w-md mx-auto"
    >
      <div className="bg-stone-950/80 backdrop-blur-xl border border-stone-800/50 rounded-2xl p-6 shadow-2xl overflow-hidden">
        {/* Logo */}
        <div className="flex justify-center mb-4">
          <QSARifyLogo size="lg" />
        </div>

        {/* Tab toggle */}
        <div className="flex items-center justify-center mb-5">
          <div className="flex bg-stone-900/60 rounded-full p-1 border border-stone-800/40">
            <button
              type="button"
              onClick={() => switchMode("signup")}
              className={`px-5 py-2 rounded-full text-sm font-medium transition-all duration-200 ${
                !isSignin
                  ? "bg-stone-800 text-white shadow-sm"
                  : "text-stone-400 hover:text-stone-200"
              }`}
            >
              Sign up
            </button>
            <button
              type="button"
              onClick={() => switchMode("signin")}
              className={`px-5 py-2 rounded-full text-sm font-medium transition-all duration-200 ${
                isSignin
                  ? "bg-stone-800 text-white shadow-sm"
                  : "text-stone-400 hover:text-stone-200"
              }`}
            >
              Sign in
            </button>
          </div>
        </div>

        {/* ── Animated form area ── */}
        <AnimatePresence mode="wait" custom={direction}>
          {isSignin ? (
            <motion.div
              key="signin"
              custom={direction}
              variants={slideVariants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: 0.25, ease: EASE }}
              className="min-h-[22rem] flex flex-col"
            >
              <h1 className="text-xl font-semibold text-white" style={{ fontFamily: "var(--font-heading)" }}>
                Sign in
              </h1>
              <p className="text-sm text-stone-400 mt-1 mb-5">
                Access your saved models and prediction history.
              </p>

              <form action={formAction} className="flex flex-col gap-4 flex-1">
                {/* Error alerts */}
                {!isOnline && (
                  <div className="flex items-center gap-2 bg-amber-500/10 border border-amber-500/30 text-amber-200 px-4 py-2.5 rounded-xl text-sm">
                    <span>🌐</span><span>No internet connection detected.</span>
                  </div>
                )}
                {signinError && (
                  <div className="flex items-center gap-2 bg-rose-500/10 border border-rose-500/30 text-rose-300 px-4 py-2.5 rounded-xl text-sm">
                    <span>⚠️</span><span>{signinError}</span>
                  </div>
                )}

                {/* Email */}
                <div className="space-y-1.5">
                  <div className="relative">
                    <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-500 pointer-events-none" />
                    <Input
                      name="email"
                      type="email"
                      placeholder="Enter your email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      onBlur={() => setTouchedEmail(true)}
                      required
                      className={`bg-stone-900/40 border rounded-xl h-11 text-white placeholder:text-stone-500 pl-11 text-sm focus-visible:ring-1 focus-visible:ring-rose-500/30 focus-visible:ring-offset-0 ${
                        emailError && touchedEmail ? "border-rose-500/50" : "border-stone-800/50 focus-visible:border-rose-500/40"
                      }`}
                    />
                  </div>
                  {emailError && touchedEmail && <p className="text-rose-400 text-xs pl-1">{emailError}</p>}
                </div>

                {/* Password */}
                <div className="space-y-1.5">
                  <div className="relative">
                    <Input
                      name="password"
                      type={showPassword ? "text" : "password"}
                      placeholder="Enter your password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      onBlur={() => setTouchedPassword(true)}
                      required
                      className={`bg-stone-900/40 border rounded-xl h-11 text-white placeholder:text-stone-500 pr-11 text-sm focus-visible:ring-1 focus-visible:ring-rose-500/30 focus-visible:ring-offset-0 ${
                        passwordError && touchedPassword ? "border-rose-500/50" : "border-stone-800/50 focus-visible:border-rose-500/40"
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-4 top-1/2 -translate-y-1/2 text-stone-500 hover:text-stone-300 transition-colors"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  {passwordError && touchedPassword && <p className="text-rose-400 text-xs pl-1">{passwordError}</p>}
                </div>

                {/* Remember / Forgot */}
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2 cursor-pointer group">
                    <Checkbox
                      id="remember-me"
                      name="remember-me"
                      className="border-stone-700 data-[state=checked]:bg-rose-600 data-[state=checked]:border-rose-600"
                    />
                    <span className="text-stone-400 text-sm group-hover:text-stone-300 transition-colors">Remember me</span>
                  </label>
                  <Link href="/forgot-password" className="text-stone-400 hover:text-white text-sm transition-colors">
                    Forgot password?
                  </Link>
                </div>

                {/* Spacer to push submit to bottom */}
                <div className="flex-1 flex items-center justify-center">
                  <div className="flex items-center justify-center gap-4 py-2">
                    <div className="flex items-center gap-1.5 text-stone-500">
                      <svg className="w-3.5 h-3.5 text-emerald-500/70" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" /></svg>
                      <span className="text-[11px]">Encrypted</span>
                    </div>
                    <div className="w-px h-3 bg-stone-800" />
                    <div className="flex items-center gap-1.5 text-stone-500">
                      <svg className="w-3.5 h-3.5 text-rose-400/70" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" /></svg>
                      <span className="text-[11px]">10k+ models</span>
                    </div>
                    <div className="w-px h-3 bg-stone-800" />
                    <div className="flex items-center gap-1.5 text-stone-500">
                      <svg className="w-3.5 h-3.5 text-sky-400/70" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M3.055 11H5a2 2 0 012 2v1a2 2 0 002 2 2 2 0 012 2v2.945M8 3.935V5.5A2.5 2.5 0 0010.5 8h.5a2 2 0 012 2 2 2 0 104 0 2 2 0 012-2h1.064M15 20.488V18a2 2 0 012-2h3.064M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                      <span className="text-[11px]">Global research</span>
                    </div>
                  </div>
                </div>

                {/* Submit */}
                <SigninSubmitButton disabled={signinDisabled} isOnline={isOnline} />
              </form>
            </motion.div>
          ) : (
            <motion.div
              key="signup"
              custom={direction}
              variants={slideVariants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: 0.25, ease: EASE }}
              className="min-h-[22rem] flex flex-col"
            >
              <h1 className="text-xl font-semibold text-white" style={{ fontFamily: "var(--font-heading)" }}>
                Create an account
              </h1>
              <p className="text-sm text-stone-400 mt-1 mb-5">
                Set up your profile to save models and track experiments.
              </p>

              <form onSubmit={handleSignup} className="flex flex-col gap-3.5 flex-1">
                {/* Error alert */}
                {signupState?.error && (
                  <div className="flex items-center gap-2 bg-rose-500/10 border border-rose-500/30 text-rose-300 px-4 py-2.5 rounded-xl text-sm">
                    <span>⚠️</span><span>{signupState.error}</span>
                  </div>
                )}

                {/* Title + First + Last name row */}
                <div className="space-y-1.5">
                  <div className="grid grid-cols-[5rem_1fr_1fr] gap-2">
                    <div>
                      <input type="hidden" name="title" value={title} />
                      <Select value={title} onValueChange={(v) => { setTitle(v); setTouchedTitle(true) }}>
                        <SelectTrigger
                          className={`bg-stone-900/40 border rounded-xl h-11 text-sm focus:ring-1 focus:ring-rose-500/30 focus:ring-offset-0 px-2.5 ${
                            !title ? "text-stone-500" : "text-white"
                          } ${titleError && touchedTitle ? "border-rose-500/50" : "border-stone-800/50 focus:border-rose-500/40"}`}
                        >
                          <SelectValue placeholder="Title" />
                        </SelectTrigger>
                        <SelectContent className="bg-stone-900 border-stone-800/60">
                          {["Mr", "Ms", "Mrs", "Dr", "Prof"].map((t) => (
                            <SelectItem key={t} value={t} className="text-stone-200 focus:bg-stone-800 focus:text-white">{t}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="relative">
                      <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-500 pointer-events-none" />
                      <Input
                        name="firstName"
                        placeholder="First name"
                        value={firstName}
                        onChange={(e) => setFirstName(e.target.value)}
                        onBlur={() => setTouchedFirstName(true)}
                        required
                        className={`bg-stone-900/40 border rounded-xl h-11 text-white placeholder:text-stone-500 pl-9 text-sm focus-visible:ring-1 focus-visible:ring-rose-500/30 focus-visible:ring-offset-0 ${
                          firstNameError && touchedFirstName ? "border-rose-500/50" : "border-stone-800/50 focus-visible:border-rose-500/40"
                        }`}
                      />
                    </div>
                    <div className="relative">
                      <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-500 pointer-events-none" />
                      <Input
                        name="lastName"
                        placeholder="Last name"
                        value={lastName}
                        onChange={(e) => setLastName(e.target.value)}
                        onBlur={() => setTouchedLastName(true)}
                        required
                        className={`bg-stone-900/40 border rounded-xl h-11 text-white placeholder:text-stone-500 pl-9 text-sm focus-visible:ring-1 focus-visible:ring-rose-500/30 focus-visible:ring-offset-0 ${
                          lastNameError && touchedLastName ? "border-rose-500/50" : "border-stone-800/50 focus-visible:border-rose-500/40"
                        }`}
                      />
                    </div>
                  </div>
                  {((titleError && touchedTitle) || (firstNameError && touchedFirstName) || (lastNameError && touchedLastName)) && (
                    <p className="text-rose-400 text-xs pl-1">
                      {(touchedTitle && titleError) || (touchedFirstName && firstNameError) || (touchedLastName && lastNameError)}
                    </p>
                  )}
                </div>

                {/* Email */}
                <div className="space-y-1.5">
                  <div className="relative">
                    <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-500 pointer-events-none" />
                    <Input
                      name="email"
                      type="email"
                      placeholder="Enter your email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      onBlur={() => setTouchedEmail(true)}
                      required
                      className={`bg-stone-900/40 border rounded-xl h-11 text-white placeholder:text-stone-500 pl-11 text-sm focus-visible:ring-1 focus-visible:ring-rose-500/30 focus-visible:ring-offset-0 ${
                        emailError && touchedEmail ? "border-rose-500/50" : "border-stone-800/50 focus-visible:border-rose-500/40"
                      }`}
                    />
                  </div>
                  {emailError && touchedEmail && <p className="text-rose-400 text-xs pl-1">{emailError}</p>}
                </div>

                {/* Password + Confirm side by side */}
                <div className="space-y-1.5">
                  <div className="grid grid-cols-2 gap-2">
                    <div className="relative">
                      <Input
                        name="password"
                        type={showPassword ? "text" : "password"}
                        placeholder="Password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        onBlur={() => setTouchedPassword(true)}
                        required
                        className={`bg-stone-900/40 border rounded-xl h-11 text-white placeholder:text-stone-500 pr-9 text-sm focus-visible:ring-1 focus-visible:ring-rose-500/30 focus-visible:ring-offset-0 ${
                          passwordError && touchedPassword ? "border-rose-500/50" : "border-stone-800/50 focus-visible:border-rose-500/40"
                        }`}
                      />
                      <button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-500 hover:text-stone-300 transition-colors">
                        {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                    <div className="relative">
                      <Input
                        name="confirmPassword"
                        type={showConfirmPassword ? "text" : "password"}
                        placeholder="Confirm"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        onBlur={() => setTouchedConfirmPassword(true)}
                        required
                        className={`bg-stone-900/40 border rounded-xl h-11 text-white placeholder:text-stone-500 pr-9 text-sm focus-visible:ring-1 focus-visible:ring-rose-500/30 focus-visible:ring-offset-0 ${
                          confirmPasswordError && touchedConfirmPassword ? "border-rose-500/50" : "border-stone-800/50 focus-visible:border-rose-500/40"
                        }`}
                      />
                      <button type="button" onClick={() => setShowConfirmPassword(!showConfirmPassword)} className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-500 hover:text-stone-300 transition-colors">
                        {showConfirmPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                  {((passwordError && touchedPassword) || (confirmPasswordError && touchedConfirmPassword)) && (
                    <p className="text-rose-400 text-xs pl-1">
                      {(touchedPassword && passwordError) || (touchedConfirmPassword && confirmPasswordError)}
                    </p>
                  )}
                  {password && passwordStrength && (
                    <div className="space-y-1.5 pt-0.5">
                      <div className="flex items-center justify-between">
                        <span className="text-stone-500 text-[11px]">Strength</span>
                        <span className={`text-[11px] font-medium ${getPasswordStrengthColor(passwordStrength.score)}`}>
                          {getPasswordStrengthLabel(passwordStrength.score)}
                        </span>
                      </div>
                      <div className="w-full bg-stone-800/60 rounded-full h-1">
                        <div
                          className={`h-1 rounded-full transition-all duration-300 ${getPasswordStrengthBarColor(passwordStrength.score)}`}
                          style={{ width: `${(passwordStrength.score / 4) * 100}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Terms */}
                <div className="flex items-start gap-3">
                  <Checkbox
                    id="terms"
                    name="terms"
                    required
                    className="mt-0.5 border-stone-700 data-[state=checked]:bg-rose-600 data-[state=checked]:border-rose-600"
                  />
                  <label htmlFor="terms" className="text-sm text-stone-400 leading-relaxed">
                    I agree to the{" "}
                    <Link href="/terms-of-service" className="text-white hover:text-rose-400 transition-colors underline underline-offset-4 decoration-stone-700 hover:decoration-rose-400">
                      Terms
                    </Link>
                    {" "}and{" "}
                    <Link href="/privacy-policy" className="text-white hover:text-rose-400 transition-colors underline underline-offset-4 decoration-stone-700 hover:decoration-rose-400">
                      Privacy Policy
                    </Link>
                  </label>
                </div>

                {/* Submit */}
                <Button
                  type="submit"
                  disabled={signupDisabled || isSubmitting}
                  className={`w-full font-medium rounded-xl h-11 text-sm transition-all duration-300 ${
                    signupDisabled || isSubmitting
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
              </form>
            </motion.div>
          )}
        </AnimatePresence>

        {/* ── Shared: Divider ── */}
        <div className="flex items-center gap-4 my-4">
          <div className="flex-1 h-px bg-stone-800/60" />
          <span className="text-stone-500 text-[11px] font-medium tracking-widest uppercase">
            or continue with
          </span>
          <div className="flex-1 h-px bg-stone-800/60" />
        </div>

        {/* ── Shared: OAuth ── */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={!!oauthLoading}
            onClick={() => handleOAuth("google")}
            className="bg-stone-800/60 border border-stone-700/60 rounded-xl h-11 flex items-center justify-center gap-2.5 hover:bg-stone-700/60 hover:border-stone-600/60 transition-all duration-200 active:scale-[0.97] disabled:opacity-50 disabled:cursor-not-allowed"
            aria-label="Continue with Google"
          >
            {oauthLoading === "google" ? (
              <Loader2 className="w-4 h-4 animate-spin text-stone-400" />
            ) : (
              <>
                <svg className="w-4 h-4" viewBox="0 0 24 24">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                </svg>
                <span className="text-sm font-medium text-stone-200">Google</span>
              </>
            )}
          </button>
          <button
            type="button"
            disabled={!!oauthLoading}
            onClick={() => handleOAuth("github")}
            className="bg-stone-800/60 border border-stone-700/60 rounded-xl h-11 flex items-center justify-center gap-2.5 hover:bg-stone-700/60 hover:border-stone-600/60 transition-all duration-200 active:scale-[0.97] disabled:opacity-50 disabled:cursor-not-allowed"
            aria-label="Continue with GitHub"
          >
            {oauthLoading === "github" ? (
              <Loader2 className="w-4 h-4 animate-spin text-stone-400" />
            ) : (
              <>
                <Github className="w-4 h-4 text-white" />
                <span className="text-sm font-medium text-stone-200">GitHub</span>
              </>
            )}
          </button>
        </div>

        {/* OAuth loading indicator */}
        {oauthLoading && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className="flex items-center gap-3 bg-stone-900/60 border border-stone-800/40 rounded-xl px-4 py-3 mt-3"
          >
            <Loader2 className="w-4 h-4 animate-spin text-rose-400 shrink-0" />
            <p className="text-stone-300 text-sm">Complete sign-in in the popup window…</p>
          </motion.div>
        )}

        {/* ── Footer ── */}
        <p className="text-center text-stone-500 text-sm pt-4">
          {isSignin ? (
            <>
              Don&apos;t have an account?{" "}
              <button
                type="button"
                onClick={() => switchMode("signup")}
                className="text-white hover:text-rose-400 transition-colors underline underline-offset-4 decoration-stone-700 hover:decoration-rose-400"
              >
                Sign up
              </button>
            </>
          ) : (
            <>
              Already have an account?{" "}
              <button
                type="button"
                onClick={() => switchMode("signin")}
                className="text-white hover:text-rose-400 transition-colors underline underline-offset-4 decoration-stone-700 hover:decoration-rose-400"
              >
                Sign in
              </button>
            </>
          )}
        </p>
      </div>
    </motion.div>
  )
}
