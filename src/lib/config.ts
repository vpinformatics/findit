export const config = {
  supabaseUrl: (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '',
  supabaseAnonKey: (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '',
  geoapifyKey: (import.meta.env.VITE_GEOAPIFY_API_KEY as string | undefined)?.trim() ?? '',
  tileUrl: (import.meta.env.VITE_MAP_TILE_URL as string | undefined)?.trim() ?? '',
  tileAttribution: (import.meta.env.VITE_MAP_TILE_ATTRIBUTION as string | undefined)?.trim() ?? '',
  orsKey: (import.meta.env.VITE_ORS_API_KEY as string | undefined)?.trim() ?? '',
}

export const isSupabaseConfigured = Boolean(config.supabaseUrl && config.supabaseAnonKey)

/** Default city; every city row in the DB carries its own centre/zoom so more cities can be added. */
export const DEFAULT_CITY = {
  slug: 'ahmedabad',
  name: 'Ahmedabad',
  center: [23.0225, 72.5714] as [number, number],
  zoom: 12,
}

export const MAX_PHOTOS = 6
export const POLL_INTERVAL_MS = 30_000
