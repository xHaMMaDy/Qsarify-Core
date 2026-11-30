const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || ""
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ""

// Check if Supabase environment variables are available
export const isSupabaseConfigured =
  typeof supabaseUrl === "string" &&
  supabaseUrl.length > 0 &&
  typeof supabaseAnonKey === "string" &&
  supabaseAnonKey.length > 0

type SupabaseClient = ReturnType<typeof import("@supabase/ssr").createBrowserClient>

// Singleton client - only created when actually needed and only on the client
let _supabaseClient: SupabaseClient | null = null

/**
 * Get the Supabase client instance.
 * This function ensures the client is only created in the browser environment.
 */
export async function getSupabase(): Promise<SupabaseClient | null> {
  // During SSR, return null
  if (typeof window === 'undefined') {
    return null
  }
  
  // Create client lazily
  if (!_supabaseClient && isSupabaseConfigured) {
    const { createBrowserClient } = await import("@supabase/ssr")
    _supabaseClient = createBrowserClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        // Disable navigator.locks to prevent AbortError during HMR/dev reloads
        lock: async (_name: string, _acquireTimeout: number, fn: () => Promise<any>) => fn(),
      },
    } as any)
  }
  
  return _supabaseClient
}

// DEPRECATED: Use getSupabase() instead
export const supabase = null

export const createClient = async () => {
  if (!isSupabaseConfigured) {
    throw new Error("Supabase is not configured. Please check your environment variables.")
  }
  const { createBrowserClient } = await import("@supabase/ssr")
  return createBrowserClient(supabaseUrl, supabaseAnonKey)
}

export async function getSupabaseClient(): Promise<SupabaseClient> {
  const client = await getSupabase()
  if (!client) {
    throw new Error("Supabase is not configured or not available in this environment.")
  }
  return client
}
