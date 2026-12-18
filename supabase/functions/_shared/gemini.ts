// Minimal Gemini REST client. The API key only ever lives in Edge Function secrets.
export interface GeminiPart {
  text?: string;
  inlineData?: { mimeType: string; data: string };
}

export function geminiConfigured(): boolean {
  return !!Deno.env.get("GEMINI_API_KEY");
}

export async function generateJson<T>(parts: GeminiPart[], responseSchema: unknown, timeoutMs = 25000): Promise<T> {
  const key = Deno.env.get("GEMINI_API_KEY");
  if (!key) throw new Error("GEMINI_API_KEY is not configured");
  const model = Deno.env.get("GEMINI_MODEL") ?? "gemini-2.5-flash";
  const base = Deno.env.get("GEMINI_API_BASE") ?? "https://generativelanguage.googleapis.com";
  const res = await fetch(`${base}/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      contents: [{ role: "user", parts }],
      generationConfig: { temperature: 0.2, responseMimeType: "application/json", responseSchema },
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    const detail = (await res.text()).slice(0, 300);
    throw new Error(`Gemini ${res.status}: ${detail}`);
  }
  const data = await res.json();
  const text: string | undefined = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error("Gemini returned no content");
  return JSON.parse(text) as T;
}

/** Download an image and return it as Gemini inline data (size-capped). */
export async function fetchImagePart(url: string, maxBytes = 1_500_000): Promise<GeminiPart | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) return null;
    const mime = res.headers.get("content-type")?.split(";")[0] ?? "image/jpeg";
    if (!/^image\/(jpeg|png|webp)$/.test(mime)) return null;
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.byteLength > maxBytes) return null;
    let bin = "";
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return { inlineData: { mimeType: mime, data: btoa(bin) } };
  } catch {
    return null;
  }
}
