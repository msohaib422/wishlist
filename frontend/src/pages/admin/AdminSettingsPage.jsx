import { useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Settings2, ShieldCheck } from 'lucide-react'
import { toast } from 'sonner'
import api from '../../lib/api'
import { PageHeader } from '../../components/ui/Misc'
import { Card, CardHeader, CardBody } from '../../components/ui/Card'
import { LoadingState } from '../../components/ui/States'
import { Input } from '../../components/ui/Input'
import Button from '../../components/ui/Button'

const FIELDS = [
  { key: 'successFeePercent', label: 'Dealer success fee (%)', hint: 'Charged only on verified sales. Buyers are never charged.', min: 0, max: 100, step: 0.5 },
  { key: 'quoteWindowDays', label: 'Quotation window (days)', hint: 'Time dealers have to quote after a group locks.', min: 1, max: 30 },
  { key: 'voteWindowDays', label: 'Voting window (days)', hint: 'Time members have to vote in each round.', min: 1, max: 30 },
  { key: 'purchaseWindowDays', label: 'Purchase window (days)', hint: 'Time buyers have to complete purchases after a deal is selected.', min: 1, max: 60 },
  { key: 'maxVotingRounds', label: 'Maximum voting rounds', hint: 'Ties trigger a new round up to this limit.', min: 1, max: 10 },
  { key: 'minGroupSize', label: 'Minimum group size', hint: 'Smallest target a group creator may choose.', min: 2, max: 50 },
  { key: 'maxGroupSize', label: 'Maximum group size', hint: 'Largest target a group creator may choose.', min: 5, max: 200 },
  { key: 'maxJoinDays', label: 'Maximum joining period (days)', hint: 'Longest permitted joining deadline.', min: 1, max: 90 },
]

export default function AdminSettingsPage() {
  const queryClient = useQueryClient()
  const { data, isLoading } = useQuery({ queryKey: ['admin', 'settings'], queryFn: () => api.get('/admin/settings') })
  const { register, handleSubmit, reset } = useForm()
  useEffect(() => { if (data?.data?.settings) reset(data.data.settings) }, [data, reset])

  const save = useMutation({
    mutationFn: (values) => api.put('/admin/settings', { settings: Object.entries(values).map(([key, value]) => ({ key, value: Number(value) })) }),
    onSuccess: () => { toast.success('Platform settings updated'); queryClient.invalidateQueries() },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not save settings'),
  })

  if (isLoading) return <LoadingState />
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader eyebrow="Configuration" title="Platform settings" description="These values drive real business rules across groups, voting, purchases and billing." />
      <Card>
        <CardHeader title="Business rules" subtitle="Changes apply to all new transitions immediately" icon={Settings2} />
        <CardBody>
          <form onSubmit={handleSubmit((v) => save.mutate(v))} className="grid gap-5 sm:grid-cols-2">
            {FIELDS.map((f) => (
              <div key={f.key}>
                <Input label={f.label} type="number" min={f.min} max={f.max} step={f.step || 1} {...register(f.key)} placeholder="Enter value" />
                <p className="mt-1 text-[11px] text-muted">{f.hint}</p>
              </div>
            ))}
            <div className="sm:col-span-2 flex items-center justify-between gap-4 border-t border-line pt-5">
              <p className="inline-flex items-center gap-2 text-[11px] text-muted"><ShieldCheck className="h-4 w-4 text-success" /> All changes are written to the audit trail.</p>
              <Button type="submit" loading={save.isPending}>Save settings</Button>
            </div>
          </form>
        </CardBody>
      </Card>
    </div>
  )
}
