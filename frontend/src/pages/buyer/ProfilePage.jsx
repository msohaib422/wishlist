import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Camera, ShieldCheck, LockKeyhole } from 'lucide-react'
import { toast } from 'sonner'
import api from '../../lib/api'
import { useAuthStore } from '../../store/authStore'
import { PageHeader } from '../../components/ui/Misc'
import { Card, CardHeader, CardBody } from '../../components/ui/Card'
import { Input } from '../../components/ui/Input'
import Button from '../../components/ui/Button'
import { initials } from '../../lib/utils'

const profileSchema = z.object({ name: z.string().min(2), phone: z.string().optional(), city: z.string().optional(), state: z.string().optional() })
const passwordSchema = z.object({ currentPassword: z.string().min(1), newPassword: z.string().min(8) })

export default function ProfilePage() {
  const { user, updateUser } = useAuthStore()
  const queryClient = useQueryClient()
  const [avatar, setAvatar] = useState(null)
  const profileForm = useForm({ resolver: zodResolver(profileSchema), defaultValues: { name: user?.name || '', phone: user?.phone || '', city: user?.city || '', state: user?.state || '' } })
  const passwordForm = useForm({ resolver: zodResolver(passwordSchema) })

  const saveProfile = useMutation({
    mutationFn: async (values) => {
      let avatarData
      if (avatar) {
        const form = new FormData()
        form.append('file', avatar)
        form.append('folder', 'avatars')
        const uploaded = await api.post('/upload/image', form, { headers: { 'Content-Type': 'multipart/form-data' } })
        avatarData = { url: uploaded.data.url, publicId: uploaded.data.publicId }
      }
      return api.patch('/auth/profile', { ...values, ...(avatarData ? { avatar: avatarData } : {}) })
    },
    onSuccess: (res) => { updateUser(res.data.user); queryClient.invalidateQueries(); toast.success('Profile updated'); setAvatar(null) },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not update profile'),
  })
  const changePassword = useMutation({
    mutationFn: (values) => api.post('/auth/change-password', values),
    onSuccess: () => { passwordForm.reset(); toast.success('Password changed') },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not change password'),
  })

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader eyebrow="Account" title="Profile settings" description="Manage your personal details and security." />
      <div className="grid gap-6 md:grid-cols-[240px_1fr]">
        <Card className="h-fit">
          <CardBody className="text-center">
            <div className="relative mx-auto h-24 w-24">
              {user?.avatar?.url ? <img src={user.avatar.url} alt="" className="h-24 w-24 rounded-2xl object-cover" /> : <span className="grid h-24 w-24 place-items-center rounded-2xl bg-ink text-2xl font-bold text-white">{initials(user?.name)}</span>}
              <label className="absolute -bottom-2 -right-2 grid h-8 w-8 cursor-pointer place-items-center rounded-lg bg-accent text-ink shadow">
                <Camera className="h-4 w-4" /><input type="file" accept="image/*" className="hidden" onChange={(e) => setAvatar(e.target.files?.[0] || null)} />
              </label>
            </div>
            <p className="mt-4 text-sm font-bold text-ink">{user?.name}</p>
            <p className="text-xs text-muted">{user?.email}</p>
            <p className="mt-3 inline-flex items-center gap-1 rounded-full bg-canvas px-3 py-1 text-[11px] font-semibold capitalize text-ink"><ShieldCheck className="h-3.5 w-3.5 text-success" /> {user?.role} account</p>
            {avatar && <p className="mt-3 text-[11px] text-accent-dark">{avatar.name} ready to upload</p>}
          </CardBody>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Personal details" subtitle="Used for group compatibility and communication" />
            <CardBody>
              <form onSubmit={profileForm.handleSubmit((v) => saveProfile.mutate(v))} className="grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2"><Input label="Full name" {...profileForm.register('name')} error={profileForm.formState.errors.name?.message} placeholder="Enter your full name" /></div>
                <Input label="Phone" {...profileForm.register('phone')} placeholder="Enter your phone number" />
                <Input label="City" {...profileForm.register('city')} placeholder="Enter your city" />
                <Input label="State" {...profileForm.register('state')} placeholder="Enter your state" />
                <div className="sm:col-span-2"><Button type="submit" loading={saveProfile.isPending}>Save changes</Button></div>
              </form>
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Security" subtitle="Keep your account safe" />
            <CardBody>
              <form onSubmit={passwordForm.handleSubmit((v) => changePassword.mutate(v))} className="grid gap-4 sm:grid-cols-2">
                <Input label="Current password" type="password" {...passwordForm.register('currentPassword')} error={passwordForm.formState.errors.currentPassword?.message} placeholder="Enter your current password" />
                <Input label="New password" type="password" {...passwordForm.register('newPassword')} error={passwordForm.formState.errors.newPassword?.message} placeholder="Enter your new password" />
                <div className="sm:col-span-2"><Button type="submit" variant="outline" loading={changePassword.isPending}><LockKeyhole className="h-4 w-4" /> Change password</Button></div>
              </form>
            </CardBody>
          </Card>
        </div>
      </div>
    </div>
  )
}
