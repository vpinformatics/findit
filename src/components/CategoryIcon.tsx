import { Backpack, FileText, Gem, Glasses, Headphones, KeyRound, Laptop, Package, PawPrint, Shirt, Smartphone, Wallet, type LucideProps } from 'lucide-react'
import type { ComponentType } from 'react'

const MAP: Record<string, ComponentType<LucideProps>> = {
  smartphone: Smartphone, laptop: Laptop, wallet: Wallet, backpack: Backpack, 'key-round': KeyRound, gem: Gem,
  'file-text': FileText, headphones: Headphones, shirt: Shirt, glasses: Glasses, 'paw-print': PawPrint, package: Package,
}
export const ICON_CHOICES = Object.keys(MAP)

export function CategoryIcon({ icon, ...props }: { icon?: string } & LucideProps) {
  const Cmp = MAP[icon ?? 'package'] ?? Package
  return <Cmp {...props} />
}
