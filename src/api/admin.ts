import { supabase } from '@/lib/supabase'
import type { Category, FlagRow, ItemType, ModerationStatus, Profile } from '@/types/db'

const rpc = async <T,>(fn: string, args?: Record<string, unknown>) => { const { data, error } = await supabase.rpc(fn, args); if (error) throw error; return data as T }

export const fetchFlagQueue = () => rpc<FlagRow[]>('admin_flag_queue')
export const moderateItem = (kind: ItemType, id: string, status: ModerationStatus, note?: string) =>
  rpc<void>('admin_moderate_item', { p_kind: kind, p_id: id, p_status: status, p_note: note ?? null })
export const resolveFlag = (flagId: string, action: 'remove' | 'dismiss', note?: string) =>
  rpc<void>('admin_resolve_flag', { p_flag_id: flagId, p_action: action, p_note: note ?? null })
export const setUser = (id: string, patch: { role?: 'user' | 'admin'; suspended?: boolean }) =>
  rpc<void>('admin_set_user', { p_user: id, p_role: patch.role ?? null, p_suspended: patch.suspended ?? null })

export interface AdminClaim { id: string; item_type: ItemType; item_title: string | null; claimant_name: string | null; owner_name: string | null; status: string; claim_message: string; answers_count: number; created_at: string }
export const fetchAdminClaims = () => rpc<AdminClaim[]>('admin_claims')

export async function fetchUsers(): Promise<Profile[]> {
  const { data, error } = await supabase.from('profiles').select('*').order('created_at', { ascending: false }).limit(200)
  if (error) throw error
  return data as Profile[]
}

export interface AdminReport { id: string; item_type: ItemType; report_code: string; title: string; category: string; locality: string; status: string; moderation_status: ModerationStatus; created_at: string; user_id: string; is_demo: boolean }
export async function fetchAllReports(): Promise<AdminReport[]> {
  const cols = 'id,report_code,title,category,locality,status,moderation_status,created_at,user_id,is_demo'
  const [l, f] = await Promise.all([
    supabase.from('lost_items').select(cols).order('created_at', { ascending: false }).limit(200),
    supabase.from('found_items').select(cols).order('created_at', { ascending: false }).limit(200),
  ])
  if (l.error) throw l.error
  if (f.error) throw f.error
  return [...(l.data ?? []).map((r) => ({ ...r, item_type: 'lost' as const })), ...(f.data ?? []).map((r) => ({ ...r, item_type: 'found' as const }))]
    .sort((a, b) => b.created_at.localeCompare(a.created_at)) as AdminReport[]
}

export async function saveCategory(c: Partial<Category> & { slug: string }, isNew: boolean): Promise<void> {
  const { error } = isNew ? await supabase.from('item_categories').insert(c) : await supabase.from('item_categories').update(c).eq('slug', c.slug)
  if (error) throw error
}
