import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { Heart } from 'lucide-react'
import api from '../../lib/api'
import VehicleCard from '../../components/VehicleCard'
import { PageHeader } from '../../components/ui/Misc'
import { EmptyState, ErrorState, SkeletonCard } from '../../components/ui/States'
import Button from '../../components/ui/Button'

export default function WishlistPage() {
  const navigate = useNavigate()
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['wishlist'], queryFn: () => api.get('/wishlist') })
  const items = (data?.data?.items || []).filter((i) => i.vehicle)

  return (
    <div>
      <PageHeader eyebrow="Your shortlist" title="Wishlist" description="Cars you're considering. Start a group for any of them to unlock collective pricing." />
      {isError ? <ErrorState onRetry={refetch} /> : isLoading ? (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{Array.from({ length: 4 }).map((_, i) => <SkeletonCard key={i} />)}</div>
      ) : items.length ? (
        <>
          <p className="mb-4 text-xs text-muted">{items.length} saved {items.length === 1 ? 'vehicle' : 'vehicles'}</p>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {items.map((item) => <VehicleCard key={item._id} vehicle={item.vehicle} saved />)}
          </div>
        </>
      ) : (
        <EmptyState icon={Heart} title="Your wishlist is empty" description="Browse the marketplace and tap the heart on cars you like." action={<Button onClick={() => navigate('/marketplace')}>Explore marketplace</Button>} />
      )}
    </div>
  )
}
