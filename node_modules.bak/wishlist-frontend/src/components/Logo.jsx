import { Link } from 'react-router-dom'
import { cn } from '../lib/utils'

export default function Logo({ to = '/', light = false, compact = false }) {
  return (
    <Link to={to} className="flex items-center gap-2.5">
      <span className="relative grid h-9 w-9 place-items-center overflow-hidden rounded-xl bg-accent text-ink shadow-sm">
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 17h14M6.5 17l1-8h9l1 8M9 9V6h6v3" />
        </svg>
      </span>
      {!compact && (
        <span className={cn('text-lg font-extrabold tracking-tight', light ? 'text-white' : 'text-ink')}>
          wishlist<span className="text-accent">.</span>
        </span>
      )}
    </Link>
  )
}
