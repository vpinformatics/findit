import { createClient } from '@supabase/supabase-js'
import { config, isSupabaseConfigured } from './config'

// When env vars are missing we still create a client (pointing nowhere) so imports never crash;
// <SetupNotice /> blocks the UI and explains what to configure.
export const supabase = createClient(
  isSupabaseConfigured ? config.supabaseUrl : 'http://localhost:54321',
  isSupabaseConfigured ? config.supabaseAnonKey : 'missing-anon-key',
  { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } },
)

/** Converts PostgREST / GoTrue / network failures into a message that is safe to show to users. */
export function errorMessage(e: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (!e) return fallback
  const err = e as { message?: string; code?: string; error_description?: string; details?: string }
  const m = err.message || err.error_description || ''
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'Network problem – please check your connection and try again.'
  if (err.code === '23505') return 'That already exists.'
  if (err.code === '42501' || /row-level security|permission denied/i.test(m)) return 'You are not allowed to do that.'
  if (/JWT expired|invalid JWT/i.test(m)) return 'Your session expired. Please sign in again.'
  return m || fallback
}
