import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate, useParams } from 'react-router-dom'
import { Heart, UsersRound, Gauge, Fuel, Settings2, CalendarDays, Armchair, Palette, Star, ArrowLeft, Plus, Flag } from 'lucide-react'
import { toast } from 'sonner'
import api from '../../lib/api'
import { useAuthStore } from '../../store/authStore'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { formatINR, cn } from '../../lib/utils'
import Button from '../../components/ui/Button'
import { Badge } from '../../components/ui/Badge'
import { Card, CardBody } from '../../components/ui/Card'
import { EmptyState, LoadingState, ErrorState } from '../../components/ui/States'

export default function VehicleDetailPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const user = useAuthStore((s) => s.user)
  const queryClient = useQueryClient()
  const [activeImage, setActiveImage] = useState(0)

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['vehicle', id],
    queryFn: () => api.get(`/catalog/vehicles/${id}`),
  })
  const { data: reviews } = useQuery({
    queryKey: ['reviews', 'vehicle', id],
    queryFn: () => api.get(`/reviews/target/vehicle/${id}`),
    enabled: Boolean(id),
  })
  const { data: wishlist } = useQuery({
    queryKey: ['wishlist'],
    queryFn: () => api.get('/wishlist'),
    enabled: Boolean(user),
  })

  const vehicle = data?.data?.vehicle
  const images = vehicle?.images?.length ? vehicle.images : [{ url: 'https://images.unsplash.com/photo-1494976388531-d1058494cdd8?auto=format&fit=crop&w=1200&q=80' }]
  const saved = wishlist?.data?.items?.some((i) => i.vehicle?._id === id)

  const toggle = useMutation({
    mutationFn: () => (saved ? api.delete(`/wishlist/${id}`) : api.post('/wishlist', { vehicle: id })),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['wishlist'] }); toast.success(saved ? 'Removed from wishlist' : 'Saved to wishlist') },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not update wishlist'),
  })

  if (isLoading) return <LoadingState />
  if (isError || !vehicle) return <div className="mx-auto max-w-3xl px-4 py-16"><ErrorState onRetry={refetch} /></div>

  const specs = [
    { icon: CalendarDays, label: 'Model year', value: vehicle.year },
    { icon: Fuel, label: 'Fuel type', value: vehicle.fuelType },
    { icon: Settings2, label: 'Transmission', value: vehicle.transmission },
    { icon: Armchair, label: 'Seats', value: vehicle.seats || 5 },
    { icon: Gauge, label: 'Engine', value: vehicle.engine || '—' },
    { icon: Palette, label: 'Colours', value: vehicle.colors?.join(', ') || '—' },
  ]

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 md:px-8 md:py-12">
      <button onClick={() => navigate(-1)} className="mb-6 inline-flex items-center gap-2 text-xs font-semibold text-muted hover:text-ink"><ArrowLeft className="h-4 w-4" /> Back</button>
      <div className="grid gap-8 lg:grid-cols-[1.2fr_0.8fr]">
        <div>
          <div className="overflow-hidden rounded-2xl border border-line bg-ink">
            <img src={images[activeImage]?.url} alt={vehicle.model} className="h-72 w-full object-cover md:h-[420px]" />
          </div>
          {images.length > 1 && (
            <div className="mt-3 flex gap-2 overflow-x-auto scrollbar-thin">
              {images.map((img, i) => (
                <button key={i} onClick={() => setActiveImage(i)} className={cn('h-16 w-20 shrink-0 overflow-hidden rounded-lg border-2', i === activeImage ? 'border-accent' : 'border-transparent')}>
                  <img src={img.url} alt="" className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          )}

          <Card className="mt-6">
            <CardBody>
              <h2 className="text-base font-bold text-ink">Specifications</h2>
              <div className="mt-5 grid gap-5 sm:grid-cols-2">
                {specs.map(({ icon: Icon, label, value }) => (
                  <div key={label} className="flex items-start gap-3">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-canvas text-muted"><Icon className="h-4 w-4" /></span>
                    <div><p className="text-[11px] text-muted">{label}</p><p className="text-sm font-semibold text-ink">{value}</p></div>
                  </div>
                ))}
              </div>
            </CardBody>
          </Card>

          <Card className="mt-6">
            <CardBody>
              <h2 className="text-base font-bold text-ink">Key features</h2>
              <div className="mt-4 flex flex-wrap gap-2">
                {(vehicle.features?.length ? vehicle.features : ['ABS', 'Airbags', 'Touchscreen']).map((f) => (
                  <span key={f} className="rounded-lg bg-canvas px-3 py-1.5 text-xs font-medium text-ink-soft">{f}</span>
                ))}
              </div>
              {(vehicle.mileage || vehicle.power) && (
                <div className="mt-5 grid grid-cols-2 gap-4 border-t border-line pt-5">
                  <div><p className="text-[11px] text-muted">Mileage</p><p className="text-sm font-bold text-ink">{vehicle.mileage || '—'}</p></div>
                  <div><p className="text-[11px] text-muted">Power</p><p className="text-sm font-bold text-ink">{vehicle.power || '—'}</p></div>
                </div>
              )}
            </CardBody>
          </Card>
        </div>

        <div>
          <div className="lg:sticky lg:top-24">
            <Card className="overflow-hidden">
              <div className="border-b border-line bg-gradient-to-br from-ink to-ink-soft p-6 text-white">
                <div className="flex items-center gap-2">{vehicle.isFeatured && <Badge tone="accent">Featured</Badge>}<Badge tone="ink">{vehicle.bodyType}</Badge></div>
                <p className="mt-4 text-xs uppercase tracking-wider text-white/50">{vehicle.manufacturer?.name}</p>
                <h1 className="mt-1 text-2xl font-extrabold">{vehicle.model}</h1>
                <p className="text-sm text-white/60">{vehicle.variant} · {vehicle.year}</p>
                <p className="mt-5 text-3xl font-extrabold text-accent">{formatINR(vehicle.exShowroomPrice, true)}</p>
                <p className="text-[11px] text-white/45">Ex-showroom price · indicative</p>
              </div>
              <CardBody className="space-y-3">
                <Button variant="accent" className="w-full" size="lg" onClick={() => navigate(user ? `/app/groups?create=${id}` : '/register')}>
                  <UsersRound className="h-4 w-4" /> Start a group for this car
                </Button>
                <Button variant="outline" className="w-full" onClick={() => user ? toggle.mutate() : navigate('/login')}>
                  <Heart className={cn('h-4 w-4', saved && 'fill-danger text-danger')} /> {saved ? 'Saved to wishlist' : 'Add to wishlist'}
                </Button>
                {(!user || user.role === 'buyer') && <Button variant="outline" className="w-full" onClick={() => user ? navigate(`/app/reviews?vehicle=${id}`) : navigate('/login')}>
                  <Star className="h-4 w-4" /> Write a review
                </Button>}
                {(!user || user.role === 'buyer') && <Button variant="ghost" className="w-full" onClick={() => user ? navigate(`/app/reviews?reportVehicle=${id}`) : navigate('/login')}>
                  <Flag className="h-4 w-4" /> Report this vehicle
                </Button>}
                <Button variant="ghost" className="w-full" onClick={() => navigate('/how-it-works')}><Plus className="h-4 w-4" /> How group buying works</Button>
              </CardBody>
            </Card>

            <Card className="mt-5">
              <CardBody>
                <div className="flex items-center justify-between"><h2 className="text-sm font-bold text-ink">Buyer reviews</h2><span className="inline-flex items-center gap-1 text-xs font-semibold text-ink"><Star className="h-3.5 w-3.5 fill-accent text-accent" /> {(reviews?.data?.items || []).length}</span></div>
                <div className="mt-4 space-y-4">
                  {(reviews?.data?.items || []).slice(0, 3).map((r) => (
                    <div key={r._id} className="border-b border-line pb-3 last:border-0">
                      <div className="flex items-center justify-between"><p className="text-xs font-bold text-ink">{r.reviewer?.name}</p><span className="text-[11px] text-accent">{'★'.repeat(r.rating)}</span></div>
                      <p className="mt-1 text-[11px] text-muted">{r.comment}</p>
                    </div>
                  ))}
                  {!reviews?.data?.items?.length && <p className="text-xs text-muted">No reviews yet. Be the first after a verified purchase.</p>}
                </div>
              </CardBody>
            </Card>
          </div>
        </div>
      </div>
    </div>
  )
}
