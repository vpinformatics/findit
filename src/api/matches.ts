import { supabase } from '@/lib/supabase'
import type { ItemType, MatchRow } from '@/types/db'

export async function fetchMyMatches(): Promise<MatchRow[]> {
  const { data, error } = await supabase.rpc('my_matches')
  if (error) throw error
  return (data ?? []) as MatchRow[]
}

export async function setMatchStatus(id: string, status: 'viewed' | 'dismissed' | 'suggested'): Promise<void> {
  const { error } = await supabase.from('ai_matches').update({ status }).eq('id', id)
  if (error) throw error
}

export async function rematchItem(kind: ItemType, id: string): Promise<number> {
  const { data, error } = await supabase.rpc('rematch_item', { p_kind: kind, p_id: id })
  if (error) throw error
  return (data as number) ?? 0
}

/** Asks the Edge Function to upgrade fallback matches with Gemini. Resolves {configured:false} when no key is set. */
export async function rescoreWithAI(matchIds: string[]): Promise<{ configured: boolean; updated: number; message?: string }> {
  const { data, error } = await supabase.functions.invoke('ai-rescore', { body: { match_ids: matchIds.slice(0, 5) } })
  if (error) throw new Error('AI re-scoring is unavailable right now.')
  return data as { configured: boolean; updated: number; message?: string }
}

/** A match is "active" while neither report has been recovered/closed and the user hasn't dismissed it. */
export const isActiveMatch = (m: MatchRow) =>
  m.status !== 'dismissed' && !['recovered', 'closed'].includes(m.lost_status) && !['recovered', 'closed'].includes(m.found_status)
