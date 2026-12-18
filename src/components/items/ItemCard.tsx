import { Link } from 'react-router-dom'
import { Coins, MapPin, Navigation } from 'lucide-react'
import { CategoryIcon } from '@/components/CategoryIcon'
import { Badge, StatusBadge, TypeBadge } from '@/components/ui'
import { useCatalog } from '@/contexts/CatalogContext'
import { cn, formatDistance, formatINR, timeAgo } from '@/lib/utils'
import type { PublicItem } from '@/types/db'

export function ItemThumb({ item, className }: { item: Pick<PublicItem, 'image_urls' | 'category' | 'item_type' | 'title'>; className?: string }) {
  const { getCategory } = useCatalog()
  const icon = getCategory(item.category)?.icon
  return item.image_urls?.[0] ? (
    <img src={item.image_urls[0]} alt={item.title} loading="lazy" decoding="async" className={cn('h-full w-full object-cover transition duration-500 group-hover:scale-105', className)} />
  ) : (
    <div className={cn('grid h-full w-full place-items-center bg-gradient-to-br', item.item_type === 'lost' ? 'from-lost-500/20 via-ink-800 to-ink-850' : 'from-found-500/20 via-ink-800 to-ink-850', className)}>
      <CategoryIcon icon={icon} className="h-10 w-10 text-white/35" />
    </div>
  )
}

export function ItemCard({ item, distanceKm }: { item: PublicItem; distanceKm?: number | null }) {
  const { categoryLabel } = useCatalog()
  return (
    <Link to={`/item/${item.id}`} className="group glass glass-hover flex flex-col overflow-hidden">
      <div className="relative aspect-[4/3] overflow-hidden bg-ink-800">
        <ItemThumb item={item} />
        <div className="absolute left-3 top-3 flex gap-1.5"><TypeBadge type={item.item_type} /></div>
        <div className="absolute right-3 top-3 flex gap-1.5">{item.is_demo && <Badge tone="amber">Demo</Badge>}{item.status !== 'open' && <StatusBadge status={item.status} />}</div>
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-ink-950/80 to-transparent" />
        {item.reward_amount ? <Badge tone="amber" className="absolute bottom-3 left-3 backdrop-blur-md"><Coins className="h-3 w-3" />{formatINR(item.reward_amount)} reward</Badge> : null}
      </div>
      <div className="flex flex-1 flex-col gap-2 p-4">
        <h3 className="line-clamp-1 font-display text-base font-semibold text-white">{item.title}</h3>
        <p className="line-clamp-2 text-sm leading-relaxed text-slate-400">{item.description}</p>
        <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-2 text-xs text-slate-400">
          <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5 text-brand-400" />{item.locality}</span>
          {distanceKm != null && <span className="inline-flex items-center gap-1 text-brand-300"><Navigation className="h-3.5 w-3.5" />{formatDistance(distanceKm)}</span>}
          <span className="ml-auto">{timeAgo(item.created_at)}</span>
        </div>
        <div className="flex items-center gap-2"><Badge>{categoryLabel(item.category)}</Badge>{item.colour && <Badge className="capitalize">{item.colour}</Badge>}</div>
      </div>
    </Link>
  )
}

export function ItemCardSkeleton() {
  return <div className="glass overflow-hidden"><div className="skeleton aspect-[4/3] rounded-none" /><div className="space-y-3 p-4"><div className="skeleton h-5 w-2/3" /><div className="skeleton h-4 w-full" /><div className="skeleton h-4 w-1/2" /></div></div>
}
