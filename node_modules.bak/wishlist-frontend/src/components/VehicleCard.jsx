import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Heart, Gauge, Fuel, Settings2, Star, Flag } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import api from '../lib/api'
import { useAuthStore } from '../store/authStore'
import { cn, formatINR } from '../lib/utils'
import { Badge } from './ui/Badge'

export default function VehicleCard({ vehicle, saved = false, compact = false }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const user = useAuthStore((s) => s.user)

  const toggleWishlist = useMutation({
    mutationFn: () =>
      saved
        ? api.delete(`/wishlist/${vehicle._id}`)
        : api.post('/wishlist', { vehicle: vehicle._id }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['wishlist'] })
      toast.success(saved ? 'Removed from wishlist' : 'Saved to wishlist')
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Could not update wishlist'),
  })

  const onHeart = (e) => {
    e.stopPropagation()
    if (!user) return navigate('/login')
    toggleWishlist.mutate()
  }

  const image = vehicle.images?.[0]?.url
  return (
    <article
      onClick={() => navigate(`/vehicles/${vehicle._id}`)}
      className="group cursor-pointer overflow-hidden rounded-2xl border border-line bg-surface shadow-soft transition-all duration-300 hover:-translate-y-1 hover:shadow-xl"
    >
      <div className={cn('relative overflow-hidden bg-gradient-to-br from-ink-soft to-ink', compact ? 'h-36' : 'h-48')}>
        {image ? (
          <img src={image} alt={`${vehicle.model} ${vehicle.variant}`} loading="lazy" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />
        ) : (
          <div className="grid h-full place-items-center text-4xl font-black text-white/10">W</div>
        )}
        <div className="absolute left-3 top-3 flex gap-1.5">
          {vehicle.isFeatured && <Badge tone="accent">Featured</Badge>}
          {vehicle.isPopular && <Badge tone="ink">Popular</Badge>}
        </div>
        <button
          onClick={onHeart}
          aria-label={saved ? 'Remove from wishlist' : 'Add to wishlist'}
          className="absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-full bg-white/95 text-ink shadow-sm transition hover:scale-110"
        >
          <Heart className={cn('h-4.5 w-4.5', saved && 'fill-danger text-danger')} />
        </button>
      </div>
      <div className="p-4">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">{vehicle.manufacturer?.name || 'Manufacturer'}</p>
        <h3 className="mt-0.5 truncate text-base font-bold text-ink">{vehicle.model} <span className="font-medium text-muted">{vehicle.variant}</span></h3>
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted">
          <span className="inline-flex items-center gap-1"><Fuel className="h-3.5 w-3.5" />{vehicle.fuelType}</span>
          <span className="inline-flex items-center gap-1"><Settings2 className="h-3.5 w-3.5" />{vehicle.transmission}</span>
          <span className="inline-flex items-center gap-1"><Gauge className="h-3.5 w-3.5" />{vehicle.seats || 5} seats</span>
        </div>
        <div className="mt-4 flex items-end justify-between border-t border-line pt-3">
          <div>
            <p className="text-[10px] uppercase tracking-wide text-muted">Ex-showroom</p>
            <p className="text-lg font-extrabold text-ink">{formatINR(vehicle.exShowroomPrice, true)}</p>
          </div>
          <div className="flex items-center gap-2">
            {(!user || user.role === 'buyer') && <button
              onClick={(e) => { e.stopPropagation(); user ? navigate(`/app/reviews?vehicle=${vehicle._id}`) : navigate('/login') }}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-accent-dark hover:bg-accent/10"
            >
              <Star className="h-3.5 w-3.5" /> Review
            </button>}
            {(!user || user.role === 'buyer') && <button
              onClick={(e) => { e.stopPropagation(); user ? navigate(`/app/reviews?reportVehicle=${vehicle._id}`) : navigate('/login') }}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-muted hover:bg-canvas hover:text-ink"
            >
              <Flag className="h-3.5 w-3.5" /> Report
            </button>}
            <span className="text-xs font-semibold text-accent-dark group-hover:underline">View details →</span>
          </div>
        </div>
      </div>
    </article>
  )
}
