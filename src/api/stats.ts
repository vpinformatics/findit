import { supabase } from '@/lib/supabase'
import type { AdminOverview, PublicStats } from '@/types/db'

export async function fetchPublicStats(): Promise<PublicStats> {
  const { data, error } = await supabase.rpc('public_stats')
  if (error) throw error
  return data as PublicStats
}
export async function fetchAdminOverview(): Promise<AdminOverview> {
  const { data, error } = await supabase.rpc('admin_overview')
  if (error) throw error
  return data as AdminOverview
}
