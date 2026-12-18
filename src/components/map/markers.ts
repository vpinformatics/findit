import L from 'leaflet'
import type { ItemType } from '@/types/db'

const GLYPH: Record<ItemType | 'picker', string> = {
  lost: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg>',
  found: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>',
  picker: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><circle cx="12" cy="12" r="3"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/></svg>',
}

export function pinIcon(kind: ItemType | 'picker', active = false): L.DivIcon {
  return L.divIcon({
    className: `findit-pin ${kind}${active ? ' active' : ''}`,
    html: `<div class="pin"><div class="pin-body"></div><div class="pin-icon">${GLYPH[kind]}</div></div>`,
    iconSize: [38, 38], iconAnchor: [10, 38], popupAnchor: [9, -34],
  })
}

export const userIcon = L.divIcon({ className: '', html: '<div class="user-dot"></div>', iconSize: [18, 18], iconAnchor: [9, 9] })

/**
 * Public coordinates are snapped to a ~330 m grid, so several reports often share one point.
 * A tiny deterministic offset (≤ ~35 m) keeps overlapping pins individually clickable without
 * changing their approximate location.
 */
export function jitter(id: string): [number, number] {
  let h = 2166136261
  for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619) }
  const a = ((h >>> 0) % 1000) / 1000, b = (((h >>> 10) >>> 0) % 1000) / 1000
  return [(a - 0.5) * 0.0006, (b - 0.5) * 0.0006]
}
