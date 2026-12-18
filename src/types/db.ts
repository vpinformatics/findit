export type ItemType = 'lost' | 'found'
export type ItemStatus = 'open' | 'potential_match' | 'claim_pending' | 'verified' | 'recovered' | 'closed'
export type ModerationStatus = 'approved' | 'flagged' | 'removed'
export type CustodyStatus = 'with_finder' | 'with_security' | 'with_institution' | 'with_authority'
export type ContactPreference = 'in_app' | 'phone' | 'email'
export type Lang = 'en' | 'hi' | 'gu'

export interface Category {
  slug: string
  label: string
  label_hi: string | null
  label_gu: string | null
  icon: string
  sort_order: number
  is_active: boolean
}

export interface Locality {
  id: string
  city_id: string
  name: string
  lat: number
  lng: number
  kind: 'locality' | 'landmark' | 'transit' | 'campus'
}

export interface City {
  id: string
  slug: string
  name: string
  center_lat: number
  center_lng: number
  default_zoom: number
}

export interface Profile {
  id: string
  full_name: string
  email: string | null
  phone: string | null
  avatar_url: string | null
  preferred_language: Lang
  role: 'user' | 'admin'
  alert_locality: string | null
  is_suspended: boolean
  created_at: string
}

/** AI vision attributes (output of the analyze-image function, reviewed by the user). */
export interface AiAttributes {
  category?: string
  colour?: string
  secondary_colours?: string[]
  brand?: string
  shape?: string
  material?: string
  features?: string[]
  confidence?: number
}

/** Row of the privacy-safe `public_items` view (coordinates are approximate). */
export interface PublicItem {
  id: string
  item_type: ItemType
  report_code: string
  title: string
  description: string
  category: string
  colour: string | null
  brand: string | null
  image_urls: string[]
  ai_attributes: AiAttributes | null
  event_date: string
  event_time: string | null
  locality: string
  landmark: string | null
  latitude: number
  longitude: number
  status: ItemStatus
  reward_amount: number | null
  verification_question: string | null
  custody_status: CustodyStatus | null
  custody_details: string | null
  is_demo: boolean
  city_id: string | null
  created_at: string
  reporter_name: string
  is_mine: boolean
}

/** Owner view: full row from lost_items / found_items. */
export interface OwnerItem {
  id: string
  item_type: ItemType
  report_code: string
  user_id: string
  title: string
  description: string
  category: string
  colour: string | null
  brand: string | null
  image_urls: string[]
  ai_attributes: AiAttributes | null
  event_date: string
  event_time: string | null
  locality: string
  landmark: string | null
  latitude: number
  longitude: number
  contact_preference: ContactPreference
  reward_amount: number | null
  verification_question: string | null
  custody_status: CustodyStatus | null
  custody_details: string | null
  private_notes: string | null
  status: ItemStatus
  moderation_status: ModerationStatus
  moderation_note: string | null
  is_demo: boolean
  created_at: string
  updated_at: string
}

export interface MatchRow {
  id: string
  lost_item_id: string
  found_item_id: string
  image_score: number | null
  description_score: number
  location_score: number
  date_score: number
  total_score: number
  distance_km: number | null
  date_diff_days: number | null
  matching_features: string[]
  differences: string[]
  explanation: string | null
  engine: 'fallback' | 'gemini'
  status: 'suggested' | 'viewed' | 'dismissed' | 'claimed' | 'confirmed'
  created_at: string
  lost_title: string
  lost_images: string[]
  lost_locality: string
  lost_date: string
  lost_category: string
  lost_code: string
  lost_status: ItemStatus
  found_title: string
  found_images: string[]
  found_locality: string
  found_date: string
  found_category: string
  found_code: string
  found_status: ItemStatus
  found_custody: CustodyStatus
  my_role: 'owner' | 'finder'
}

export type ClaimStatus = 'pending' | 'approved' | 'rejected' | 'recovered' | 'cancelled'
export interface Claim {
  id: string
  item_type: ItemType
  item_id: string
  claimant_id: string
  item_owner_id: string
  related_item_id: string | null
  match_id: string | null
  item_title: string | null
  item_image: string | null
  claimant_name: string | null
  owner_name: string | null
  claim_message: string
  private_verification_answers: Record<string, string>
  status: ClaimStatus
  owner_response: string | null
  handover_place: string | null
  handover_time: string | null
  handover_note: string | null
  handed_over_at: string | null
  recovered_at: string | null
  created_at: string
  updated_at: string
}

export interface Message {
  id: string
  claim_id: string
  sender_id: string
  receiver_id: string
  message: string
  is_read: boolean
  created_at: string
}

export type NotificationType = 'match' | 'claim_new' | 'claim_approved' | 'claim_rejected' | 'recovered' | 'message' | 'nearby' | 'system'
export interface AppNotification {
  id: string
  user_id: string
  title: string
  message: string
  type: NotificationType
  related_item_id: string | null
  related_item_type: ItemType | null
  related_match_id: string | null
  related_claim_id: string | null
  is_read: boolean
  created_at: string
}

export interface PublicStats {
  lost_reports: number
  found_reports: number
  recovered: number
  potential_matches: number
  localities: number
}

export interface AdminOverview {
  users: number
  suspended_users: number
  lost_reports: number
  found_reports: number
  removed_reports: number
  open_flags: number
  matches: number
  claims_total: number
  claims_pending: number
  claims_approved: number
  recovered_items: number
  recovery_rate: number
  by_category: { category: string; lost: number; found: number }[]
}

export interface FlagRow {
  flag_id: string
  item_type: ItemType
  item_id: string
  reason: string
  flag_status: 'open' | 'dismissed' | 'actioned'
  flagged_at: string
  flag_count: number
  item_title: string
  item_description: string
  item_locality: string
  item_moderation: ModerationStatus
  item_status: ItemStatus
  owner_id: string
  owner_name: string | null
  owner_recent_reports: number
}
