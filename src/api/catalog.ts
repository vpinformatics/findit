import { supabase } from '@/lib/supabase'
import type { Category, City, Locality } from '@/types/db'

export async function fetchCatalog(citySlug = 'ahmedabad'): Promise<{ city: City; categories: Category[]; localities: Locality[] }> {
  const [cityRes, catRes] = await Promise.all([
    supabase.from('cities').select('*').eq('slug', citySlug).maybeSingle(),
    supabase.from('item_categories').select('*').order('sort_order'),
  ])
  if (cityRes.error) throw cityRes.error
  if (catRes.error) throw catRes.error
  if (!cityRes.data) throw new Error(`City “${citySlug}” is not configured – did you run the migrations?`)
  const locRes = await supabase.from('localities').select('*').eq('city_id', cityRes.data.id).order('name')
  if (locRes.error) throw locRes.error
  return { city: cityRes.data as City, categories: catRes.data as Category[], localities: locRes.data as Locality[] }
}
