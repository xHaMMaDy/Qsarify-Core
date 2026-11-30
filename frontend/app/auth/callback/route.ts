import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { getAuthOrigin } from '@/lib/supabase/auth-origin'

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const code = searchParams.get('code')
  const error = searchParams.get('error')
  const errorDescription = searchParams.get('error_description')

  const origin = await getAuthOrigin(process.env.NEXT_PUBLIC_SITE_URL || 'https://qsarify.com')
  const cookieStore = await cookies()
  const isPopup = cookieStore.get('oauth_popup')?.value === 'true'

  console.log(`[Auth Callback] Hit! code=${!!code} error=${error || 'none'} isPopup=${isPopup}`)

  if (error) {
    console.error('[Auth Callback] OAuth error:', error, errorDescription)
    if (isPopup) {
      return NextResponse.redirect(`${origin}/auth/popup-close?success=false&error=oauth_error`)
    }
    return NextResponse.redirect(`${origin}/login?error=oauth_error`)
  }

  if (code) {
    // In @supabase/ssr v0.8.0, setAll is called asynchronously via
    // onAuthStateChange AFTER exchangeCodeForSession resolves.
    // We use a promise to wait for it.
    const pendingCookies: Array<{ name: string; value: string; options: any }> = []
    let setAllResolve: () => void
    const setAllCalled = new Promise<void>((resolve) => { setAllResolve = resolve })

    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll() {
            return cookieStore.getAll()
          },
          setAll(cookiesToSet) {
            cookiesToSet.forEach(({ name, value, options }) => {
              pendingCookies.push({ name, value, options })
              try { cookieStore.set(name, value, options) } catch {}
            })
            setAllResolve()
          },
        },
      }
    )

    const { data: { user }, error: exchangeError } = await supabase.auth.exchangeCodeForSession(code)

    if (exchangeError || !user) {
      console.error('[Auth Callback] Code exchange error:', exchangeError?.message)
      const errUrl = isPopup
        ? `${origin}/auth/popup-close?success=false&error=exchange_failed`
        : `${origin}/login?error=oauth_error`
      return NextResponse.redirect(errUrl)
    }

    // Wait for onAuthStateChange → setAll (up to 5s timeout)
    await Promise.race([setAllCalled, new Promise(r => setTimeout(r, 5000))])

    console.log('[Auth Callback] Exchange success')

    const meta = user.user_metadata || {}
    const onboarded = meta.onboarding_completed ||
      (meta.title && meta.first_name && meta.last_name)
    const redirectTo = onboarded ? '/dashboard' : '/onboarding'

    let targetUrl: string
    if (isPopup) {
      targetUrl = `${origin}/auth/popup-close?success=true&redirectTo=${encodeURIComponent(redirectTo)}`
    } else {
      targetUrl = `${origin}${redirectTo}`
    }

    const response = NextResponse.redirect(targetUrl)

    // Set every session cookie on the redirect response
    for (const { name, value, options } of pendingCookies) {
      response.cookies.set(name, value, options)
    }

    if (isPopup) {
      response.cookies.set('oauth_popup', '', { path: '/', maxAge: 0 })
    }

    const cookieCount = typeof response.headers.getSetCookie === 'function'
      ? response.headers.getSetCookie().length
      : pendingCookies.length
    console.log(`[Auth Callback] Redirecting to ${targetUrl} with ${cookieCount} Set-Cookie headers`)

    return response
  }

  if (isPopup) {
    return NextResponse.redirect(`${origin}/auth/popup-close?success=false&error=no_code`)
  }
  return NextResponse.redirect(`${origin}/login`)
}

