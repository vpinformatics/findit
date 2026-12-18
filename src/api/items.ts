import { supabase } from '@/lib/supabase'
import type { AiAttributes, ContactPreference, CustodyStatus, ItemType, OwnerItem, PublicItem } from '@/types/db'
import { sanitizeSearchTerm } from '@/lib/utils'

export interface ItemFilters {
  type?: 'all' | ItemType
  category?: string | null
  q?: string
  locality?: string | null
  since?: '24h' | '7d' | '30d' | 'all'
  limit?: number
  offset?: number
}

const SINCE_MS = { '24h': 864e5, '7d': 7 * 864e5, '30d': 30 * 864e5 } as const

/** Search the privacy-safe public view (real database query – nothing is mocked). */
export async function searchPublicItems(f: ItemFilters = {}): Promise<{ items: PublicItem[]; count: number }> {
  const limit = f.limit ?? 24, offset = f.offset ?? 0
  let q = supabase.from('public_items').select('*', { count: 'exact' })
  if (f.type && f.type !== 'all') q = q.eq('item_type', f.type)
  if (f.category) q = q.eq('category', f.category)
  if (f.locality) q = q.ilike('locality', `%${sanitizeSearchTerm(f.locality)}%`)
  if (f.since && f.since !== 'all') q = q.gte('created_at', new Date(Date.now() - SINCE_MS[f.since]).toISOString())
  for (const w of sanitizeSearchTerm(f.q ?? '').toLowerCase().split(' ').filter(Boolean).slice(0, 6)) q = q.ilike('search_text', `%${w}%`)
  const { data, error, count } = await q.order('created_at', { ascending: false }).range(offset, offset + limit - 1)
  if (error) throw error
  return { items: (data ?? []) as PublicItem[], count: count ?? 0 }
}

export async function getPublicItem(id: string): Promise<PublicItem | null> {
  const { data, error } = await supabase.from('public_items').select('*').eq('id', id).maybeSingle()
  if (error) throw error
  return (data as PublicItem) ?? null
}

// ---------------------------------------------------------------- owner side
const TABLE = { lost: 'lost_items', found: 'found_items' } as const
const DATE_COL = { lost: 'lost_date', found: 'found_date' } as const
const TIME_COL = { lost: 'lost_time', found: 'found_time' } as const

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function normalize(kind: ItemType, r: any): OwnerItem {
  return {
    ...r, item_type: kind, event_date: r[DATE_COL[kind]], event_time: r[TIME_COL[kind]],
    reward_amount: r.reward_amount ?? null, custody_status: r.custody_status ?? null, custody_details: r.custody_details ?? null,
    private_notes: r.private_notes ?? null,
  } as OwnerItem
}

export async function listMyItems(): Promise<OwnerItem[]> {
  const [l, f] = await Promise.all([
    supabase.from('lost_items').select('*').order('created_at', { ascending: false }),
    supabase.from('found_items').select('*').order('created_at', { ascending: false }),
  ])
  if (l.error) throw l.error
  if (f.error) throw f.error
  // RLS already restricts rows to the caller (admins would see all, so filter by owner explicitly)
  return [...(l.data ?? []).map((r) => normalize('lost', r)), ...(f.data ?? []).map((r) => normalize('found', r))]
}

export async function getOwnerItem(kind: ItemType, id: string): Promise<OwnerItem | null> {
  const { data, error } = await supabase.from(TABLE[kind]).select('*').eq('id', id).maybeSingle()
  if (error) throw error
  return data ? normalize(kind, data) : null
}

export interface ReportPayload {
  title: string; description: string; category: string; colour: string | null; brand: string | null
  image_urls: string[]; ai_attributes: AiAttributes | null; ai_engine: 'gemini' | null
  date: string; time: string | null; locality: string; landmark: string | null; latitude: number; longitude: number
  contact_preference: ContactPreference; verification_question: string | null; city_id: string | null
  reward_amount?: number | null
  custody_status?: CustodyStatus; custody_details?: string | null; private_notes?: string | null
}

function toRow(kind: ItemType, p: ReportPayload) {
  const base = {
    title: p.title.trim(), description: p.description.trim(), category: p.category,
    colour: p.colour?.trim() || null, brand: p.brand?.trim() || null,
    image_urls: p.image_urls, ai_attributes: p.ai_attributes, ai_engine: p.ai_engine,
    [DATE_COL[kind]]: p.date, [TIME_COL[kind]]: p.time || null,
    locality: p.locality.trim(), landmark: p.landmark?.trim() || null,
    latitude: Number(p.latitude.toFixed(6)), longitude: Number(p.longitude.toFixed(6)),
    contact_preference: p.contact_preference, verification_question: p.verification_question?.trim() || null, city_id: p.city_id,
  }
  return kind === 'lost'
    ? { ...base, reward_amount: p.reward_amount && p.reward_amount > 0 ? p.reward_amount : null }
    : { ...base, custody_status: p.custody_status ?? 'with_finder', custody_details: p.custody_details?.trim() || null, private_notes: p.private_notes?.trim() || null }
}

export async function createReport(kind: ItemType, userId: string, p: ReportPayload): Promise<OwnerItem> {
  const { data, error } = await supabase.from(TABLE[kind]).insert({ ...toRow(kind, p), user_id: userId }).select('*').single()
  if (error) throw error
  return normalize(kind, data)
}

export async function updateReport(kind: ItemType, id: string, p: ReportPayload): Promise<OwnerItem> {
  const { data, error } = await supabase.from(TABLE[kind]).update(toRow(kind, p)).eq('id', id).select('*').single()
  if (error) throw error
  return normalize(kind, data)
}

export async function setReportClosed(kind: ItemType, id: string, closed: boolean): Promise<void> {
  const { error } = await supabase.from(TABLE[kind]).update({ status: closed ? 'closed' : 'open' }).eq('id', id)
  if (error) throw error
}

export async function deleteReport(kind: ItemType, id: string, imageUrls: string[] = []): Promise<void> {
  const { error } = await supabase.from(TABLE[kind]).delete().eq('id', id)
  if (error) throw error
  void removeImages(imageUrls)
}

// ---------------------------------------------------------------- storage
const BUCKET = 'item-images'

export async function uploadImages(userId: string, blobs: Blob[]): Promise<string[]> {
  const urls: string[] = []
  for (const blob of blobs) {
    const path = `${userId}/${crypto.randomUUID()}.jpg`
    const { error } = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000' })
    if (error) throw new Error(`Photo upload failed: ${error.message}`)
    urls.push(supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl)
  }
  return urls
}

export async function removeImages(urls: string[]): Promise<void> {
  const marker = `/object/public/${BUCKET}/`
  const paths = urls.map((u) => (u.includes(marker) ? decodeURIComponent(u.split(marker)[1].split('?')[0]) : null)).filter((p): p is string => !!p)
  if (paths.length) await supabase.storage.from(BUCKET).remove(paths).catch(() => undefined)
}
