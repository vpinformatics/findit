// analyze-image — Gemini vision analysis for the report form.
// POST { images: [{ mimeType, data(base64) }, …≤3], kind?: 'lost'|'found' }
// → { configured, analysis? }  The user always reviews/edits the suggestion; nothing is auto-submitted.
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders, json, preflight } from "../_shared/http.ts";
import { generateJson, geminiConfigured, type GeminiPart } from "../_shared/gemini.ts";
import { clamp01, cleanList } from "../_shared/scoring.ts";

const CATEGORIES = ["mobile_phones", "laptops", "wallets", "bags", "keys", "jewellery", "documents",
  "electronics", "clothing", "accessories", "pets", "other"];

const SCHEMA = {
  type: "OBJECT",
  properties: {
    category: { type: "STRING", enum: CATEGORIES },
    title: { type: "STRING" },
    colour: { type: "STRING" },
    secondary_colours: { type: "ARRAY", items: { type: "STRING" } },
    brand: { type: "STRING" },
    shape: { type: "STRING" },
    material: { type: "STRING" },
    features: { type: "ARRAY", items: { type: "STRING" } },
    description: { type: "STRING" },
    confidence: { type: "NUMBER" },
  },
  required: ["category", "title", "colour", "description", "confidence"],
};

const PROMPT = `You help people report lost or found belongings in an Indian city.
Look at the photograph(s) of ONE item and describe it for a lost-and-found listing.
Rules:
- category must be one of: ${CATEGORIES.join(", ")}.
- colour: the single dominant colour as a plain word (e.g. "black", "navy blue", "silver").
- brand: only if a brand name/logo is clearly visible, otherwise an empty string.
- shape: a short word or phrase (e.g. "rectangular", "bi-fold", "round").
- features: up to 6 DISTINGUISHING visual details (stickers, scratches, charms, patterns, zip colour, case design…).
- description: 1-2 neutral sentences. Do not guess the owner or the place.
- PRIVACY: never transcribe ID/document numbers, card numbers, phone numbers or names written on the item, and never describe people's faces. If such details are visible, just say "personal details visible" in features.
- confidence: 0..1 for how sure you are of category and colour.`;

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  // Authentication – only signed-in FindIt users may spend AI quota.
  const authHeader = req.headers.get("Authorization") ?? "";
  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: userData, error: authError } = await supabase.auth.getUser();
  if (authError || !userData?.user) return json({ error: "Please sign in to use AI analysis." }, 401);

  if (!geminiConfigured()) {
    return json({ configured: false, message: "AI analysis is not configured on this server. Fill the form manually." });
  }

  let body: { images?: { mimeType?: string; data?: string }[]; kind?: string };
  try { body = await req.json(); } catch { return json({ error: "Invalid JSON" }, 400); }

  const images = (body.images ?? []).slice(0, 3).filter((i) =>
    i && typeof i.data === "string" && /^image\/(jpeg|png|webp)$/.test(i.mimeType ?? "") && i.data.length < 2_500_000);
  if (images.length === 0) return json({ error: "Send 1-3 JPEG/PNG/WebP images (max ~1.8 MB each)." }, 400);

  const parts: GeminiPart[] = [
    { text: PROMPT + `\nThis is a ${body.kind === "found" ? "FOUND" : "LOST"} item report.` },
    ...images.map((i) => ({ inlineData: { mimeType: i.mimeType!, data: i.data! } })),
  ];

  try {
    const raw = await generateJson<Record<string, unknown>>(parts, SCHEMA);
    const category = CATEGORIES.includes(String(raw.category)) ? String(raw.category) : "other";
    const analysis = {
      category,
      title: String(raw.title ?? "").slice(0, 100),
      colour: String(raw.colour ?? "").toLowerCase().slice(0, 40),
      secondary_colours: cleanList(raw.secondary_colours, 3, 30),
      brand: String(raw.brand ?? "").slice(0, 60),
      shape: String(raw.shape ?? "").toLowerCase().slice(0, 60),
      material: String(raw.material ?? "").toLowerCase().slice(0, 60),
      features: cleanList(raw.features, 6),
      description: String(raw.description ?? "").slice(0, 500),
      confidence: clamp01(raw.confidence),
    };
    return json({ configured: true, analysis });
  } catch (e) {
    console.error("analyze-image failed:", e instanceof Error ? e.message : e);
    return json({ configured: true, error: "The AI service could not analyse this image. You can fill the form manually." }, 502);
  }
});
