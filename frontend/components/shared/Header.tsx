"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { motion, AnimatePresence } from "framer-motion"
import {
  Menu,
  X,
  Database,
  FlaskConical,
  Brain,
  Beaker,
  FileText,
  LayoutDashboard,
  LogOut,
  User,
  ChevronDown,
} from "lucide-react"
import { cn } from "@/lib/utils"
import { useAuth } from "@/lib/contexts/AuthContext"
import NotificationCenter from "./NotificationCenter"
import QSARifyLogo from "./QSARifyLogo"
import MagneticWrap from "./MagneticWrap"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

const EASE_OUT_QUART: [number, number, number, number] = [0.25, 1, 0.5, 1]

const landingNavItems = [
  { name: "Features", href: "#features" },
  { name: "How It Works", href: "#how-it-works" },
  { name: "Platform", href: "#platform" },
  { name: "FAQ", href: "#faq" },
]

const appNavItems = [
  { name: "Data Collection", href: "/DataCollection", icon: Database },
  { name: "Model Bench", href: "/ModelBench", icon: FlaskConical },
  { name: "Model Playground", href: "/ModelPlayground", icon: Brain },
  { name: "AD Predict", href: "/ADPredictModel", icon: Beaker },
]

const AUTH_ROUTES = ["/login", "/signup", "/forgot-password", "/reset-password", "/verify-email-code", "/confirm-email"]

interface HeaderProps {
  onChangelogOpen?: () => void
}

export default function Header({ onChangelogOpen }: HeaderProps) {
  const pathname = usePathname()
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false)
  const { user, loading, signOut } = useAuth()

  const isLanding = pathname === "/"
  const isDashboard = pathname === "/dashboard" || pathname?.startsWith("/dashboard/")
  const isAuth = AUTH_ROUTES.some((r) => pathname === r || pathname?.startsWith(r + "/"))

  const handleSignOut = async () => {
    try {
      await signOut()
    } catch (error) {
      console.error("Sign out error:", error)
    }
  }

  const getUserDisplayName = () => {
    if (!user) return ""
    const metadata = user.user_metadata
    if (metadata?.title && metadata?.first_name && metadata?.last_name) {
      return `${metadata.title} ${metadata.first_name} ${metadata.last_name}`
    }
    return user.email
  }

  // ─── Compact Dashboard Header ───
  if (isDashboard) {
    return (
      <motion.header
        className="fixed top-0 left-0 right-0 z-50 h-14 bg-stone-950/80 backdrop-blur-xl border-b border-stone-800/40"
      >
        <div className="h-full max-w-[1800px] mx-auto flex items-center justify-between px-6">
          {/* Logo */}
          <Link href="/" className="flex items-center gap-2 group">
            <QSARifyLogo size="sm" />
          </Link>

          {/* Right side — Back to App + User */}
          <div className="flex items-center gap-3">
            <Link
              href="/DataCollection"
              className="inline-flex items-center gap-2 px-4 py-1.5 text-sm text-stone-400 hover:text-white rounded-full border border-stone-800/60 hover:border-stone-700 transition-all duration-200"
            >
              <FlaskConical className="h-3.5 w-3.5" />
              <span>Back to App</span>
            </Link>

            <NotificationCenter iconOnly />

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="flex items-center gap-1.5 rounded-full border border-stone-800/60 px-2 py-1.5 text-stone-400 hover:text-white transition-colors">
                  <div className="flex h-6 w-6 items-center justify-center rounded-full bg-rose-600 text-white">
                    <User className="h-3.5 w-3.5" />
                  </div>
                  <span className="max-w-[120px] truncate text-xs hidden lg:block">
                    {getUserDisplayName()}
                  </span>
                  <ChevronDown className="h-3 w-3" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56 bg-stone-900 border-stone-800/60">
                <DropdownMenuLabel className="font-normal">
                  <div className="flex flex-col space-y-1">
                    <p className="text-sm font-medium leading-none text-stone-200">{getUserDisplayName()}</p>
                    <p className="text-xs leading-none text-stone-500">{user?.email}</p>
                  </div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator className="bg-stone-800/60" />
                <DropdownMenuItem onClick={handleSignOut} className="cursor-pointer text-rose-400 focus:text-rose-300 focus:bg-stone-800/50">
                  <LogOut className="mr-2 h-4 w-4" />
                  <span>Sign out</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </motion.header>
    )
  }

  // ─── Standard Header (Landing / App pages / Auth) ───
  return (
    <motion.header
      className="fixed top-4 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-2rem)] max-w-[1200px]"
    >
      <div className="rounded-full bg-stone-950 border border-stone-800/60 shadow-[0_4px_30px_rgba(0,0,0,0.4)] flex h-14 items-center justify-between px-6">
        {/* Logo */}
        <Link href="/" className="flex items-center gap-2 group">
          <QSARifyLogo size="sm" />
        </Link>

        {/* Desktop Navigation — context-aware */}
        {isLanding ? (
          <nav className="hidden md:flex items-center gap-1">
            {landingNavItems.map((item) => (
              <Link
                key={item.name}
                href={item.href}
                className="relative px-4 py-2 text-sm text-stone-400 hover:text-white transition-colors duration-200 group"
                onClick={(e) => {
                  e.preventDefault()
                  document.querySelector(item.href)?.scrollIntoView({ behavior: "smooth" })
                }}
              >
                {item.name}
                <span className="absolute bottom-0 left-1/2 -translate-x-1/2 w-0 h-[2px] bg-rose-500 group-hover:w-3/4 transition-all duration-300 rounded-full" />
              </Link>
            ))}
          </nav>
        ) : !isAuth ? (
          <nav className="hidden md:flex items-center gap-1">
            {appNavItems.map((item) => {
              const isActive = pathname === item.href
              return (
                <Link
                  key={item.name}
                  href={item.href}
                  className={cn(
                    "relative inline-flex items-center gap-1.5 px-3 py-2 text-sm transition-colors duration-200",
                    isActive ? "text-white" : "text-stone-400 hover:text-white"
                  )}
                >
                  {/* Sliding frosted background */}
                  {isActive && (
                    <motion.span
                      layoutId="nav-active-bg"
                      className="absolute inset-0 rounded-full bg-white/[0.06] border border-white/[0.08]"
                      transition={{ type: "spring", stiffness: 380, damping: 30 }}
                    />
                  )}
                  {/* Sliding glow bar */}
                  {isActive && (
                    <motion.span
                      layoutId="nav-active-bar"
                      className="absolute -bottom-[7px] left-[20%] right-[20%] h-[3px] rounded-full bg-rose-500"
                      style={{ boxShadow: "0 0 8px 2px rgba(225,29,72,0.5), 0 0 20px 4px rgba(225,29,72,0.2)" }}
                      transition={{ type: "spring", stiffness: 380, damping: 30 }}
                    />
                  )}
                  <item.icon className="relative z-10 h-3.5 w-3.5" />
                  <span className="relative z-10">{item.name}</span>
                </Link>
              )
            })}
          </nav>
        ) : null}

        {/* Desktop Right Side — auth state */}
        <div className="hidden md:flex items-center gap-2">
          {onChangelogOpen && (
            <button
              onClick={onChangelogOpen}
              className="p-2 text-stone-500 hover:text-white transition-colors"
            >
              <FileText className="h-4 w-4" />
              <span className="sr-only">Changelog</span>
            </button>
          )}
          {loading ? (
            <div className="h-4 w-4 animate-spin rounded-full border-2 border-stone-600 border-t-stone-300" />
          ) : user ? (
            <>
              <NotificationCenter iconOnly />
              <Link
                href="/dashboard"
                className={cn(
                  "inline-flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-full transition-colors",
                  pathname === "/dashboard"
                    ? "text-rose-400"
                    : "text-stone-400 hover:text-white"
                )}
              >
                <LayoutDashboard className="h-3.5 w-3.5" />
                Dashboard
              </Link>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button className="flex items-center gap-1.5 rounded-full border border-stone-800/60 px-2 py-1.5 text-stone-400 hover:text-white transition-colors">
                    <div className="flex h-6 w-6 items-center justify-center rounded-full bg-rose-600 text-white">
                      <User className="h-3.5 w-3.5" />
                    </div>
                    <span className="max-w-[100px] truncate text-xs hidden lg:block">
                      {getUserDisplayName()}
                    </span>
                    <ChevronDown className="h-3 w-3" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuLabel className="font-normal">
                    <div className="flex flex-col space-y-1">
                      <p className="text-sm font-medium leading-none">{getUserDisplayName()}</p>
                      <p className="text-xs leading-none text-muted-foreground">{user.email}</p>
                    </div>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={handleSignOut} className="cursor-pointer text-destructive">
                    <LogOut className="mr-2 h-4 w-4" />
                    <span>Sign out</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          ) : (
            <>
              <Link
                href="/login"
                className="text-sm text-stone-400 hover:text-white transition-colors px-3 py-2"
              >
                Log in
              </Link>
              <MagneticWrap>
                <Link
                  href="/signup"
                  className="px-5 py-2 rounded-full bg-gradient-to-r from-rose-600 to-red-500 text-white text-sm font-semibold hover:shadow-[0_4px_20px_rgba(225,29,72,0.4)] transition-shadow duration-300"
                >
                  Get Started
                </Link>
              </MagneticWrap>
            </>
          )}
        </div>

        {/* Mobile hamburger */}
        <button
          className="md:hidden p-2 text-stone-400"
          onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          aria-label="Toggle menu"
        >
          {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {/* Mobile dropdown */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.3, ease: EASE_OUT_QUART }}
            className="md:hidden mt-2 rounded-2xl bg-stone-950 border border-stone-800/60 shadow-[0_4px_30px_rgba(0,0,0,0.4)] overflow-hidden"
          >
            <div className="px-6 py-4 space-y-1">
              {isLanding
                ? landingNavItems.map((item, i) => (
                    <motion.div
                      key={item.name}
                      initial={{ opacity: 0, x: -20 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: i * 0.05 }}
                    >
                      <Link
                        href={item.href}
                        className="block py-3 text-stone-300 hover:text-white transition-colors"
                        onClick={(e) => {
                          e.preventDefault()
                          setMobileMenuOpen(false)
                          document.querySelector(item.href)?.scrollIntoView({ behavior: "smooth" })
                        }}
                      >
                        {item.name}
                      </Link>
                    </motion.div>
                  ))
                : !isAuth
                  ? appNavItems.map((item, i) => {
                      const isActive = pathname === item.href
                      return (
                        <motion.div
                          key={item.name}
                          initial={{ opacity: 0, x: -20 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{ delay: i * 0.05 }}
                        >
                          <Link
                            href={item.href}
                            onClick={() => setMobileMenuOpen(false)}
                            className={cn(
                              "flex items-center gap-3 py-3 transition-colors",
                              isActive ? "text-rose-400" : "text-stone-300 hover:text-white"
                            )}
                          >
                            <item.icon className="h-4 w-4" />
                            {item.name}
                          </Link>
                        </motion.div>
                      )
                    })
                  : null}

              {/* Auth section */}
              <div className="flex flex-wrap gap-3 mt-4 pt-4 border-t border-stone-800">
                {loading ? (
                  <div className="h-4 w-4 animate-spin rounded-full border-2 border-stone-600 border-t-stone-300" />
                ) : user ? (
                  <>
                    <Link
                      href="/dashboard"
                      onClick={() => setMobileMenuOpen(false)}
                      className="text-stone-300 hover:text-white transition-colors"
                    >
                      Dashboard
                    </Link>
                    <button
                      onClick={() => { handleSignOut(); setMobileMenuOpen(false) }}
                      className="text-rose-400 hover:text-rose-300 transition-colors"
                    >
                      Sign out
                    </button>
                  </>
                ) : (
                  <>
                    <Link
                      href="/login"
                      onClick={() => setMobileMenuOpen(false)}
                      className="text-stone-400 hover:text-white transition-colors"
                    >
                      Log in
                    </Link>
                    <Link
                      href="/signup"
                      onClick={() => setMobileMenuOpen(false)}
                      className="px-5 py-2 rounded-full bg-gradient-to-r from-rose-600 to-red-500 text-white text-sm font-semibold"
                    >
                      Get Started
                    </Link>
                  </>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.header>
  )
}
