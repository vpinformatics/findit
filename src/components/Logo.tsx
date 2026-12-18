import { Link } from 'react-router-dom'
import { cn } from '@/lib/utils'

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn('h-9 w-9', className)} aria-hidden>
      <defs><linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#3d7bff" /><stop offset="1" stopColor="#8b5cf6" /></linearGradient></defs>
      <rect width="64" height="64" rx="18" fill="rgba(255,255,255,0.06)" stroke="rgba(255,255,255,0.14)" />
      <circle cx="29" cy="29" r="12.5" fill="none" stroke="url(#lg)" strokeWidth="6" />
      <path d="M39 39l11 11" stroke="url(#lg)" strokeWidth="6" strokeLinecap="round" />
      <circle cx="29" cy="29" r="3.2" fill="#34d399" />
    </svg>
  )
}

export function Logo({ className }: { className?: string }) {
  return (
    <Link to="/" className={cn('group inline-flex items-center gap-2.5', className)} aria-label="FindIt home">
      <LogoMark className="transition group-hover:scale-105" />
      <span className="font-display text-xl font-semibold tracking-tight text-white">Find<span className="gradient-text">It</span></span>
    </Link>
  )
}
