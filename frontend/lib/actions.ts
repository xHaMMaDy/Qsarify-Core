"use server"

import { createClient } from "@/lib/supabase/server"
import { getAuthOrigin } from "@/lib/supabase/auth-origin"
import { redirect } from "next/navigation"

function getAuthBaseUrl() {
  const configuredUrl =
    process.env.NODE_ENV === "production"
      ? process.env.NEXT_PUBLIC_SITE_URL
      : process.env.NEXT_PUBLIC_DEV_SUPABASE_REDIRECT_URL || process.env.NEXT_PUBLIC_SITE_URL
  const fallback = process.env.NODE_ENV === "production" ? "http://localhost:3000" : "http://localhost:5001"
  return (configuredUrl || fallback).replace(/\/+$/, "")
}

async function getAuthRedirect(path: string) {
  return `${await getAuthOrigin(getAuthBaseUrl())}${path}`
}

export async function signIn(prevState: any, formData: FormData) {
  // Check if formData is valid
  if (!formData) {
    return { error: "Form data is missing" }
  }

  const email = formData.get("email")
  const password = formData.get("password")

  // Validate required fields
  if (!email || !password) {
    return { error: "Email and password are required" }
  }

  const supabase = await createClient()

  try {
    const { error } = await supabase.auth.signInWithPassword({
      email: email.toString(),
      password: password.toString(),
    })

    if (error) {
      console.log("[v0] Login error:", error.message)
      return { error: error.message }
    }
  } catch (error: any) {
    console.error("[v0] Unexpected login error:", error)
    return { error: "An unexpected error occurred. Please try again." }
  }

  console.log("[auth] Login successful")

  const next = formData.get("next")
  const safeNext = typeof next === "string" && next.startsWith("/") && !next.startsWith("//") && !next.includes("\\") ? next : "/dashboard"
  // `redirect` throws a framework control-flow exception. Keep it outside the
  // provider-error catch so a successful session is not converted to an error.
  redirect(safeNext)
}

export async function signUp(prevState: any, formData: FormData) {
  // Check if formData is valid
  if (!formData) {
    return { error: "Form data is missing" }
  }

  const email = formData.get("email")
  const password = formData.get("password")
  const title = formData.get("title")
  const firstName = formData.get("firstName")
  const lastName = formData.get("lastName")

  // Validate required fields
  if (!email || !password || !title || !firstName || !lastName) {
    return { error: "All fields are required" }
  }

  const supabase = await createClient()

  try {
    const { error } = await supabase.auth.signUp({
      email: email.toString(),
      password: password.toString(),
      options: {
        emailRedirectTo: await getAuthRedirect("/auth/callback"),
        data: {
          title: title.toString(),
          first_name: firstName.toString(),
          last_name: lastName.toString(),
          full_name: `${firstName.toString()} ${lastName.toString()}`, // For backward compatibility
        },
      },
    })

    if (error) {
      return { error: error.message }
    }

    return { success: "Check your email to confirm your account." }
  } catch (error) {
    console.error("Sign up error:", error)
    return { error: "An unexpected error occurred. Please try again." }
  }
}

export async function signOut() {
  const supabase = await createClient()
  await supabase.auth.signOut()
  redirect("/login")
}

export async function requestPasswordReset(prevState: any, formData: FormData) {
  // Check if formData is valid
  if (!formData) {
    return { error: "Form data is missing" }
  }

  const email = formData.get("email")

  // Validate required fields
  if (!email) {
    return { error: "Email is required" }
  }

  const supabase = await createClient()

  try {
    const { error } = await supabase.auth.resetPasswordForEmail(
      email.toString(),
      {
        redirectTo: await getAuthRedirect("/reset-password"),
      }
    )

    if (error) {
      console.log("[v0] Password reset error:", error.message)
      return { error: error.message }
    }

    console.log("[v0] Password reset email sent successfully")
    return { success: "Check your email for password reset instructions." }
  } catch (error: any) {
    console.error("[v0] Unexpected password reset error:", error)
    return { error: "An unexpected error occurred. Please try again." }
  }
}

export async function updatePassword(prevState: any, formData: FormData) {
  // Check if formData is valid
  if (!formData) {
    return { error: "Form data is missing" }
  }

  const password = formData.get("password")
  const confirmPassword = formData.get("confirmPassword")

  // Validate required fields
  if (!password || !confirmPassword) {
    return { error: "Password and confirmation are required" }
  }

  // Validate password match
  if (password !== confirmPassword) {
    return { error: "Passwords do not match" }
  }

  // Validate password strength (must match client-side rules)
  const pw = password.toString()
  if (pw.length < 8) {
    return { error: "Password must be at least 8 characters long" }
  }
  if (!/[A-Z]/.test(pw)) {
    return { error: "Password must contain at least one uppercase letter" }
  }
  if (!/[a-z]/.test(pw)) {
    return { error: "Password must contain at least one lowercase letter" }
  }
  if (!/\d/.test(pw)) {
    return { error: "Password must contain at least one number" }
  }

  const supabase = await createClient()

  try {
    console.log("[v0] Updating password")

    const { error } = await supabase.auth.updateUser({
      password: password.toString(),
    })

    if (error) {
      console.log("[v0] Password update error:", error.message)
      return { error: error.message }
    }

    console.log("[v0] Password updated successfully")
    return { success: "Password updated successfully. You can now sign in with your new password." }
  } catch (error: any) {
    console.error("[v0] Unexpected password update error:", error)
    return { error: "An unexpected error occurred. Please try again." }
  }
}

export async function resendConfirmationEmail(prevState: any, formData: FormData) {
  // Check if formData is valid
  if (!formData) {
    return { error: "Form data is missing" }
  }

  const email = formData.get("email")

  // Validate required fields
  if (!email) {
    return { error: "Email is required" }
  }

  const supabase = await createClient()

  try {
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email: email.toString(),
      options: { emailRedirectTo: await getAuthRedirect("/auth/callback") }
    })

    if (error) {
      console.log("[v0] Resend confirmation error:", error.message)
      return { error: error.message }
    }

    console.log("[v0] Confirmation email resent successfully")
    return { success: "Confirmation email sent. Please check your inbox." }
  } catch (error: any) {
    console.error("[v0] Unexpected resend confirmation error:", error)
    return { error: "An unexpected error occurred. Please try again." }
  }
}

export async function signInWithGoogle() {
  const supabase = await createClient()

  try {
    console.log("[v0] Initiating Google OAuth sign in")

    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: await getAuthRedirect("/auth/callback") }
    })

    if (error) {
      console.log("[v0] Google OAuth error:", error.message)
      throw error
    }

    if (data.url) {
      console.log("[v0] Redirecting to Google OAuth URL")
      redirect(data.url)
    }
  } catch (error: any) {
    console.error("[v0] Unexpected Google OAuth error:", error)
    throw error
  }
}

export async function signInWithGitHub() {
  const supabase = await createClient()

  try {
    console.log("[v0] Initiating GitHub OAuth sign in")

    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'github',
      options: { redirectTo: await getAuthRedirect("/auth/callback") }
    })

    if (error) {
      console.log("[v0] GitHub OAuth error:", error.message)
      throw error
    }

    if (data.url) {
      console.log("[v0] Redirecting to GitHub OAuth URL")
      redirect(data.url)
    }
  } catch (error: any) {
    console.error("[v0] Unexpected GitHub OAuth error:", error)
    throw error
  }
}
