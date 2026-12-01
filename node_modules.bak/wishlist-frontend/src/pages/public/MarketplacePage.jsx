import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Search, SlidersHorizontal, X } from 'lucide-react'
import api from '../../lib/api'
import VehicleCard from '../../components/VehicleCard'
import { EmptyState, ErrorState, SkeletonCard } from '../../components/ui/States'
import { Pagination, PageHeader } from '../../components/ui/Misc'
import { Input, Select } from '../../components/ui/Input'
import Button from '../../components/ui/Button'
import { BODY_TYPES, FUEL_TYPES, TRANSMISSIONS } from '../../lib/constants'

export default function MarketplacePage() {
  const [filters, setFilters] = useState({ page: 1, search: '', bodyType: '', fuelType: '', transmission: '', minPrice: '', maxPrice: '', sort: 'newest' })
  const [showFilters, setShowFilters] = useState(false)
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['vehicles', filters],
    queryFn: () => {
      const params = new URLSearchParams(Object.entries(filters).filter(([, v]) => v !== '' && v !== null))
      return api.get(`/catalog/vehicles?${params}`)
    },
  })

  const set = (key, value) => setFilters((f) => ({ ...f, [key]: value, page: 1 }))
  const activeCount = Object.values(filters).filter((v, i) => i > 0 && v !== '' && v !== 'newest').length

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 md:px-8 md:py-12">
      <PageHeader eyebrow="Browse" title="Marketplace" description="Explore cars available for group buying. Filter by body type, fuel and budget." />
      <div className="mb-6 flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            value={filters.search}
            onChange={(e) => set('search', e.target.value)}
            placeholder="Search by model, variant or engine…"
            className="h-11 w-full rounded-xl border border-line bg-surface pl-10 pr-4 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent/20"
          />
        </div>
        <Button variant="outline" className="sm:hidden" onClick={() => setShowFilters((v) => !v)}><SlidersHorizontal className="h-4 w-4" /> Filters {activeCount > 0 && `(${activeCount})`}</Button>
        <Select value={filters.sort} onChange={(e) => set('sort', e.target.value)} className="sm:w-48">
          <option value="newest">Newest first</option>
          <option value="price_asc">Price: low to high</option>
          <option value="price_desc">Price: high to low</option>
          <option value="popular">Popular</option>
        </Select>
      </div>

      <div className="grid gap-6 lg:grid-cols-[240px_1fr]">
        <aside className={`${showFilters ? 'block' : 'hidden'} lg:block`}>
          <div className="sticky top-24 space-y-4 rounded-2xl border border-line bg-surface p-5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold uppercase tracking-wide text-ink">Filters</p>
              {activeCount > 0 && <button onClick={() => setFilters({ page: 1, search: filters.search, bodyType: '', fuelType: '', transmission: '', minPrice: '', maxPrice: '', sort: filters.sort })} className="inline-flex items-center gap-1 text-[11px] text-danger hover:underline"><X className="h-3 w-3" /> Clear</button>}
            </div>
            <Select label="Body type" value={filters.bodyType} onChange={(e) => set('bodyType', e.target.value)}>
              <option value="">All body types</option>
              {BODY_TYPES.map((b) => <option key={b}>{b}</option>)}
            </Select>
            <Select label="Fuel type" value={filters.fuelType} onChange={(e) => set('fuelType', e.target.value)}>
              <option value="">All fuels</option>
              {FUEL_TYPES.map((b) => <option key={b}>{b}</option>)}
            </Select>
            <Select label="Transmission" value={filters.transmission} onChange={(e) => set('transmission', e.target.value)}>
              <option value="">Any transmission</option>
              {TRANSMISSIONS.map((b) => <option key={b}>{b}</option>)}
            </Select>
            <div className="grid grid-cols-2 gap-2">
              <Input label="Min price" type="number" placeholder="0" value={filters.minPrice} onChange={(e) => set('minPrice', e.target.value)} />
              <Input label="Max price" type="number" placeholder="Any" value={filters.maxPrice} onChange={(e) => set('maxPrice', e.target.value)} />
            </div>
          </div>
        </aside>

        <div>
          {isError ? <ErrorState onRetry={refetch} /> : isLoading ? (
            <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 6 }).map((_, i) => <SkeletonCard key={i} />)}</div>
          ) : data?.data?.length ? (
            <>
              <p className="mb-4 text-xs text-muted">{data.meta.total} vehicles found</p>
              <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{data.data.map((v) => <VehicleCard key={v._id} vehicle={v} />)}</div>
              <div className="mt-6 rounded-2xl border border-line bg-surface"><Pagination meta={data.meta} onPage={(p) => setFilters((f) => ({ ...f, page: p }))} /></div>
            </>
          ) : (
            <EmptyState title="No vehicles match your filters" description="Try widening your search or clearing a filter." action={<Button variant="outline" onClick={() => setFilters({ page: 1, search: '', bodyType: '', fuelType: '', transmission: '', minPrice: '', maxPrice: '', sort: 'newest' })}>Clear filters</Button>} />
          )}
        </div>
      </div>
    </div>
  )
}
