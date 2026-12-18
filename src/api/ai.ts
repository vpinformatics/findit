import { supabase } from '@/lib/supabase'
import { blobToBase64 } from '@/lib/image'

export interface ImageAnalysis {
  category: string; title: string; colour: string; secondary_colours: string[]; brand: string; shape: string
  material: string; features: string[]; description: string; confidence: number
}
export type AnalyzeResult = { configured: false; message: string } | { configured: true; analysis: ImageAnalysis }

/** Sends up to 3 optimised photos to the `analyze-image` Edge Function (Gemini key never reaches the browser). */
export async function analyzeImages(blobs: Blob[], kind: 'lost' | 'found'): Promise<AnalyzeResult> {
  const images = await Promise.all(blobs.slice(0, 3).map(async (b) => ({ mimeType: 'image/jpeg', data: await blobToBase64(b) })))
  const { data, error } = await supabase.functions.invoke('analyze-image', { body: { images, kind } })
  if (error) {
    let detail = ''
    try { detail = (await (error as { context?: Response }).context?.json())?.error ?? '' } catch { /* ignore */ }
    throw new Error(detail || 'AI analysis is unavailable right now. You can fill in the form manually.')
  }
  return data as AnalyzeResult
}
