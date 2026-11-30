import { createClient } from '@/lib/supabase/server'
import { NextResponse } from 'next/server'

export async function GET() {
  try {
    const supabase = await createClient()
    const { data: { user }, error } = await supabase.auth.getUser()
    
    if (error) {
      console.log('[API] Session check failed')
      return NextResponse.json({ user: null, error: error.message }, { status: 401 })
    }
    
    console.log('[API] Session check completed:', user ? 'authenticated' : 'anonymous')
    return NextResponse.json({ user, error: null })
  } catch (error) {
    console.error('[API] Session check exception:', error)
    return NextResponse.json({ user: null, error: 'Internal server error' }, { status: 500 })
  }
}
