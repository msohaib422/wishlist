import { useMemo } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useMutation } from '@tanstack/react-query'
import { ShieldCheck, LockKeyhole } from 'lucide-react'
import { toast } from 'sonner'
import api from '../../lib/api'
import { useAuthStore } from '../../store/authStore'
import { PageHeader } from '../../components/ui/Misc'
import { Card, CardBody, CardHeader } from '../../components/ui/Card'
import { Input } from '../../components/ui/Input'
import Button from '../../components/ui/Button'
import ProfileInformationCard from '../../components/ProfileInformationCard'
import { initials } from '../../lib/utils'

const passwordSchema = z.object({
  currentPassword: z.string().min(1, 'Enter your current password'),
  newPassword: z.string().min(8, 'Use at least 8 characters for your new password'),
})

export default function ProfilePage({ showPassword = true }) {
  const { user } = useAuthStore()
  const passwordForm = useForm({ resolver: zodResolver(passwordSchema) })

  const changePassword = useMutation({
    mutationFn: (values) => api.post('/auth/change-password', values),
    onSuccess: (res) => {
      if (res?.data?.token) useAuthStore.getState().setToken(res.data.token)
      passwordForm.reset()
      toast.success('Password changed successfully')
    },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not change password'),
  })

  const picture = useMemo(() => user?.avatar?.url, [user?.avatar?.url])

  return (
    <div>
      <PageHeader
        eyebrow="Account"
        title="Profile settings"
        description={showPassword ? 'Manage your personal details, profile picture, and security.' : 'Manage your personal details and profile picture. Password settings are under Security & Privacy in Settings.'}
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          <ProfileInformationCard />
          {showPassword && (
            <Card>
              <CardHeader title="Password" subtitle="Keep your account safe" />
              <CardBody>
                <form onSubmit={passwordForm.handleSubmit((v) => changePassword.mutate(v))} className="grid gap-4 sm:grid-cols-2">
                  <Input label="Current password" type="password" autoComplete="current-password" {...passwordForm.register('currentPassword')} error={passwordForm.formState.errors.currentPassword?.message} placeholder="Enter your current password" />
                  <Input label="New password" type="password" autoComplete="new-password" {...passwordForm.register('newPassword')} error={passwordForm.formState.errors.newPassword?.message} placeholder="Enter your new password" />
                  <div className="sm:col-span-2"><Button type="submit" variant="outline" loading={changePassword.isPending}><LockKeyhole className="h-4 w-4" /> Change password</Button></div>
                </form>
              </CardBody>
            </Card>
          )}
        </div>

        <aside className="space-y-5">
          <Card>
            <CardBody>
              <div className="flex items-center gap-3">
                {picture ? <img src={picture} alt="Profile picture" className="h-16 w-16 rounded-2xl object-cover" /> : <span className="grid h-16 w-16 place-items-center rounded-2xl bg-ink text-xl font-bold text-white">{initials(user?.name)}</span>}
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-ink">{user?.name}</p>
                  <p className="truncate text-xs text-muted">{user?.email}</p>
                </div>
              </div>
              <div className="mt-4 flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-success" />
                <p className="text-xs font-semibold text-ink">{user?.role} account</p>
              </div>
            </CardBody>
          </Card>
        </aside>
      </div>
    </div>
  )
}
