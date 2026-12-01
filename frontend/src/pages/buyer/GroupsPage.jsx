import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { UsersRound, Plus, MapPin, Clock, ArrowRight, Search } from 'lucide-react'
import { toast } from 'sonner'
import api from '../../lib/api'
import { useAuthStore } from '../../store/authStore'
import { PageHeader, Tabs, Progress } from '../../components/ui/Misc'
import { StatusBadge } from '../../components/ui/Badge'
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/States'
import { Input, Select, Textarea } from '../../components/ui/Input'
import Button from '../../components/ui/Button'
import { Modal } from '../../components/ui/Modal'
import { formatINR, timeLeft, getErrorMessage, getFieldErrors } from '../../lib/utils'

const createSchema = z.object({
  vehicle: z.string().min(1, 'Choose a vehicle'),
  title: z.string().min(6, 'At least 6 characters'),
  targetSize: z.coerce.number().min(5).max(50),
  joinDeadline: z.string().min(1, 'Choose a joining deadline'),
  city: z.string().min(1, 'City is required'),
  state: z.string().min(1, 'State is required'),
  description: z.string().optional(),
})

function CreateGroupModal({ open, onClose, vehicleId }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { data: vehicles } = useQuery({ queryKey: ['vehicles', 'all'], queryFn: () => api.get('/catalog/vehicles?limit=100') })
  const { register, handleSubmit, setValue, reset, setError, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(createSchema),
    defaultValues: { targetSize: 10, vehicle: vehicleId || '' },
  })

  useEffect(() => {
    if (open) {
      reset({ targetSize: 10, vehicle: vehicleId || '', city: '', state: '' })
    }
  }, [open, vehicleId, reset])

  const create = useMutation({
    mutationFn: (values) => api.post('/groups', {
      ...values,
      joinDeadline: new Date(values.joinDeadline).toISOString(),
      targetSize: Number(values.targetSize),
    }),
    onSuccess: async (res) => {
      await queryClient.invalidateQueries({ queryKey: ['groups'], refetchType: 'all' })
      toast.success('Group created!')
      onClose()
      navigate(`/groups/${res.data.group._id}`)
    },
    onError: (err) => {
      const details = getFieldErrors(err)
      if (Array.isArray(details)) details.forEach(({ field, messages }) => { if (field && messages?.length) setError(field, { message: messages[0] }) })
      toast.error(getErrorMessage(err) || 'Could not create group')
    },
  })

  return (
    <Modal open={open} onOpenChange={(v) => !v && onClose()} title="Create a buying group" description="Set a target and deadline. Once enough buyers join, dealers can quote." size="lg"
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button form="create-group-form" type="submit" loading={isSubmitting || create.isPending}>Create group</Button></>}>
      <form id="create-group-form" onSubmit={handleSubmit((v) => create.mutate(v))} className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Select label="Vehicle" {...register('vehicle')} error={errors.vehicle?.message}>
            <option value="">Select a vehicle…</option>
            {(vehicles?.data || []).map((v) => <option key={v._id} value={v._id}>{v.manufacturer?.name} {v.model} {v.variant}</option>)}
          </Select>
        </div>
        <div className="sm:col-span-2"><Input label="Group title" placeholder="e.g. Creta SX(O) group buy — Mumbai" {...register('title')} error={errors.title?.message} /></div>
        <Textarea label="Description (optional)" placeholder="Tell buyers about your group…" {...register('description')} />
        <div>
          <Input label="Target members" type="number" min="5" max="50" {...register('targetSize')} error={errors.targetSize?.message} placeholder="Enter target members" />
          <p className="mt-1 text-[11px] text-muted">Minimum 5, maximum 50 buyers.</p>
        </div>
        <Input label="Joining deadline" type="datetime-local" {...register('joinDeadline')} error={errors.joinDeadline?.message} />
        <div className="grid grid-cols-2 gap-3 sm:col-span-2">
          <Input label="City" {...register('city')} error={errors.city?.message} placeholder="Enter your city" />
          <Input label="State" {...register('state')} error={errors.state?.message} placeholder="Enter your state" />
        </div>
      </form>
    </Modal>
  )
}

function GroupCard({ group, onJoin, joining }) {
  const navigate = useNavigate()
  return (
    <div className="flex flex-col rounded-2xl border border-line bg-surface p-5 transition hover:-translate-y-0.5 hover:shadow-lg">
      <div className="flex items-start justify-between gap-3">
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-accent/15 text-accent-dark"><UsersRound className="h-5 w-5" /></span>
        <StatusBadge status={group.status} />
      </div>
      <h3 className="mt-4 text-sm font-bold leading-snug text-ink">{group.title}</h3>
      <p className="mt-1 text-xs text-muted">{group.vehicle?.manufacturer?.name} {group.vehicle?.model} · {group.vehicle?.variant}</p>
      <div className="mt-3 flex flex-wrap gap-3 text-[11px] text-muted">
        {group.city && <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" />{group.city}</span>}
        <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" />{timeLeft(group.joinDeadline)}</span>
      </div>
      <div className="mt-4">
        <div className="flex justify-between text-[11px] text-muted"><span>{group.memberCount} of {group.targetSize} members</span><span>{group.progressPercent || 0}%</span></div>
        <Progress className="mt-1.5" value={group.progressPercent || 0} />
      </div>
      <div className="mt-5 flex gap-2">
        <Button variant="outline" size="sm" className="flex-1" onClick={() => navigate(`/groups/${group._id}`)}>Details</Button>
        {group.status === 'forming' && !group.isMember && <Button size="sm" className="flex-1" loading={joining} onClick={() => onJoin(group._id)}>Join group</Button>}
        {group.isMember && <Button variant="soft" size="sm" className="flex-1" onClick={() => navigate(`/groups/${group._id}`)}>Open <ArrowRight className="h-3.5 w-3.5" /></Button>}
      </div>
    </div>
  )
}

export default function GroupsPage() {
  const [params, setParams] = useSearchParams()
  const [tab, setTab] = useState('discover')
  const [search, setSearch] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const user = useAuthStore((s) => s.user)

  useEffect(() => {
    if (params.get('create')) { setCreateOpen(true) }
  }, [params])

  const { data: discover, isLoading: dLoading, isError, refetch } = useQuery({
    queryKey: ['groups', 'discover', user?._id, search],
    queryFn: () => api.get(`/groups?status=forming&compatible=true&limit=50${search ? `&city=${encodeURIComponent(search)}` : ''}`),
    enabled: tab === 'discover',
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
  })
  const { data: mine, isLoading: mLoading } = useQuery({
    queryKey: ['groups', 'mine', user?._id],
    queryFn: () => api.get('/groups/mine'),
    enabled: tab === 'mine',
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
  })

  const join = useMutation({
    mutationFn: (id) => api.post(`/groups/${id}/join`),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ['groups'], refetchType: 'all' }); toast.success('You joined the group!') },
    onError: (err) => toast.error(getErrorMessage(err) || 'Could not join group'),
  })

  const closeCreate = () => { setCreateOpen(false); if (params.get('create')) setParams({}, { replace: true }) }
  const groups = tab === 'discover' ? (discover?.data || []) : (mine?.data?.items || [])
  const loading = tab === 'discover' ? dLoading : mLoading

  return (
    <div>
      <PageHeader eyebrow="Group buying" title="Buying groups" description="Join buyers who want the same car, or start your own group."
        actions={<Button variant="accent" onClick={() => setCreateOpen(true)}><Plus className="h-4 w-4" /> Create group</Button>} />
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Tabs value={tab} onChange={setTab} tabs={[{ value: 'discover', label: 'Discover' }, { value: 'mine', label: 'My groups' }]} className="w-full max-w-xs" />
        {tab === 'discover' && (
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Filter by city…" className="h-10 w-full rounded-xl border border-line bg-surface pl-9 pr-3 text-xs outline-none focus:border-accent" />
          </div>
        )}
      </div>

      {isError ? <ErrorState onRetry={refetch} /> : loading ? <LoadingState /> : groups.length ? (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {groups.map((g) => <GroupCard key={g._id} group={g} onJoin={(id) => join.mutate(id)} joining={join.isPending && join.variables === g._id} />)}
        </div>
      ) : (
        <EmptyState icon={UsersRound} title={tab === 'mine' ? 'You haven’t joined a group yet' : 'No compatible groups right now'}
          description={tab === 'mine' ? 'Discover a group for your car or create one.' : 'Be the first to create a group for this car in your area.'}
          action={<Button onClick={() => setCreateOpen(true)}>Create a group</Button>} />
      )}
      <CreateGroupModal open={createOpen} onClose={closeCreate} vehicleId={params.get('create')} />
    </div>
  )
}
