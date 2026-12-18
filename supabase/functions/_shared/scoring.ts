// Score combination shared by ai-rescore and its unit test. Mirrors the SQL fallback
// (supabase/migrations/0003_logic.sql): image 40 %, description 30 %, location 20 %, date 10 %,
// with weights re-normalised when a component is unavailable.
export const WEIGHTS = { image: 0.4, description: 0.3, location: 0.2, date: 0.1 } as const;

export function combineScores(parts: { image: number | null; description: number; location: number; date: number }): number {
  let sum = 0;
  let w = 0;
  const add = (v: number | null, weight: number) => {
    if (v === null || Number.isNaN(v)) return;
    sum += clamp01(v) * weight;
    w += weight;
  };
  add(parts.image, WEIGHTS.image);
  add(parts.description, WEIGHTS.description);
  add(parts.location, WEIGHTS.location);
  add(parts.date, WEIGHTS.date);
  return w === 0 ? 0 : Math.round((sum / w) * 10000) / 10000;
}

export function clamp01(n: unknown): number {
  const v = typeof n === "number" ? n : Number(n);
  if (!Number.isFinite(v)) return 0;
  return Math.min(1, Math.max(0, v));
}

export function cleanList(v: unknown, max: number, maxLen = 120): string[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((x): x is string => typeof x === "string")
    .map((x) => x.replace(/\s+/g, " ").trim().slice(0, maxLen))
    .filter(Boolean)
    .slice(0, max);
}
