import { supabase } from '@/lib/supabase'
import type { Claim, ItemType, Message } from '@/types/db'

export async function fetchMyClaims(): Promise<Claim[]> {
  const { data, error } = await supabase.from('claims').select('*').order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []) as Claim[]
}

export interface ClaimInput {
  itemType: ItemType; itemId: string; message: string
  answers: Record<string, string>; relatedItemId?: string | null; matchId?: string | null
}
export async function createClaim(i: ClaimInput): Promise<Claim> {
  const { data, error } = await supabase.from('claims').insert({
    item_type: i.itemType, item_id: i.itemId, claim_message: i.message.trim(),
    private_verification_answers: i.answers, related_item_id: i.relatedItemId ?? null, match_id: i.matchId ?? null,
  }).select('*').single()
  if (error) throw error
  return data as Claim
}

const rpc = async (fn: string, args: Record<string, unknown>) => { const { data, error } = await supabase.rpc(fn, args); if (error) throw error; return data }
export const respondToClaim = (id: string, approve: boolean, note?: string) => rpc('respond_to_claim', { p_claim_id: id, p_approve: approve, p_note: note ?? null })
export const cancelClaim = (id: string) => rpc('cancel_claim', { p_claim_id: id })
export const setHandover = (id: string, place: string, time: string | null, note?: string) =>
  rpc('set_handover', { p_claim_id: id, p_place: place, p_time: time, p_note: note ?? null })
export const markHandedOver = (id: string) => rpc('mark_handed_over', { p_claim_id: id })
export const confirmRecovery = (id: string) => rpc('confirm_recovery', { p_claim_id: id })
export const claimContact = async (id: string) =>
  (await rpc('claim_contact', { p_claim_id: id })) as { allowed: boolean; preference?: string; name?: string; phone?: string | null; email?: string | null; reason?: string | null }

export async function fetchMessages(claimId: string): Promise<Message[]> {
  const { data, error } = await supabase.from('messages').select('*').eq('claim_id', claimId).order('created_at')
  if (error) throw error
  return (data ?? []) as Message[]
}
export async function sendMessage(claimId: string, senderId: string, text: string): Promise<void> {
  const { error } = await supabase.from('messages').insert({ claim_id: claimId, sender_id: senderId, message: text.trim() })
  if (error) throw error
}
export async function markMessagesRead(claimId: string, userId: string): Promise<void> {
  await supabase.from('messages').update({ is_read: true }).eq('claim_id', claimId).eq('receiver_id', userId).eq('is_read', false)
}

export async function submitFlag(itemType: ItemType, itemId: string, reason: string): Promise<void> {
  const { error } = await supabase.from('report_flags').insert({ item_type: itemType, item_id: itemId, reason: reason.trim() })
  if (error) throw error
}
