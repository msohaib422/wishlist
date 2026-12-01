import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Camera, ShieldCheck, LockKeyhole, Upload } from 'lucide-react'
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
  const [cnicFile, setCnicFile] = useState(null)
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
      let cnicData
      if (cnicFile) {
        if (!['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(cnicFile.type)) {
          throw new Error('CNIC image must be JPG, JPEG, PNG, or WEBP')
        }
        if (cnicFile.size > 5 * 1024 * 1024) {
          throw new Error('CNIC image must be smaller than 5MB')
        }
        const form = new FormData()
        form.append('file', cnicFile)
        form.append('folder', 'cnic')
        const uploaded = await api.post('/upload/image', form, { headers: { 'Content-Type': 'multipart/form-data' } })
        cnicData = { url: uploaded.data.url, publicId: uploaded.data.publicId }
      }
      return api.patch('/auth/profile', { ...values, ...(avatarData ? { avatar: avatarData } : {}), ...(cnicData ? { cnicImage: cnicData } : {}) })
    },
    onSuccess: (res) => { updateUser(res.data.user); queryClient.invalidateQueries(); toast.success('Profile updated'); setAvatar(null); setCnicFile(null) },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not update profile'),
  })
  const changePassword = useMutation({
    mutationFn: (values) => api.post('/auth/change-password', values),
    onSuccess: () => { passwordForm.reset(); toast.success('Password changed') },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not change password'),
  })

  return (
    <div>
      <PageHeader eyebrow="Account" title="Profile settings" description="Manage your personal details, verification documents, and security." />
      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          <Card>
            <CardHeader title="Personal details" subtitle="This information is used for group compatibility and communication" />
            <CardBody>
              <form onSubmit={profileForm.handleSubmit((v) => saveProfile.mutate(v))} className="grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2"><Input label="Full name" {...profileForm.register('name')} error={profileForm.formState.errors.name?.message} placeholder="Enter your full name" /></div>
                <Input label="Phone" {...profileForm.register('phone')} placeholder="Enter your phone number" />
                <Input label="City" {...profileForm.register('city')} placeholder="Enter your city" />
                <Input label="State" {...profileForm.register('state')} placeholder="Enter your state" />
                <div className="sm:col-span-2 space-y-2">
                  <span className="block text-xs font-semibold text-ink-soft">CNIC Picture</span>
                  <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-line bg-canvas/60 p-3 transition hover:border-accent">
                    <Upload className="h-5 w-5 shrink-0 text-muted" />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-ink">Upload CNIC picture</p>
                      <p className="text-[11px] text-muted">JPG, JPEG, PNG, WEBP up to 5MB</p>
                    </div>
                    <input type="file" accept="image/jpeg,image/jpg,image/png,image/webp" className="hidden" onChange={(e) => setCnicFile(e.target.files?.[0] || null)} />
                  </label>
                  {(user?.cnicImage?.url || cnicFile) && (
                    <img src={cnicFile ? URL.createObjectURL(cnicFile) : user?.cnicImage?.url} alt="CNIC" className="h-32 w-full rounded-xl object-cover ring-1 ring-line" />
                  )}
                  {cnicFile && <p className="text-[11px] text-accent-dark">{cnicFile.name} ready to upload</p>}
                </div>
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

        <aside className="space-y-5">
          <Card>
            <CardBody>
              <div className="flex items-center gap-3">
                {user?.avatar?.url ? <img src={user.avatar.url} alt="" className="h-16 w-16 rounded-2xl object-cover" /> : <span className="grid h-16 w-16 place-items-center rounded-2xl bg-ink text-xl font-bold text-white">{initials(user?.name)}</span>}
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-ink">{user?.name}</p>
                  <p className="truncate text-xs text-muted">{user?.email}</p>
                </div>
              </div>
              <div className="mt-4 flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-success" />
                <p className="text-xs font-semibold text-ink">{user?.role} account</p>
              </div>
              <label className="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-lg bg-canvas px-3 py-2 text-xs font-semibold text-ink transition hover:bg-accent/10">
                <Camera className="h-4 w-4" /> Change avatar
                <input type="file" accept="image/*" className="hidden" onChange={(e) => setAvatar(e.target.files?.[0] || null)} />
              </label>
              {avatar && <p className="mt-2 text-[11px] text-accent-dark">{avatar.name} ready to upload</p>}
            </CardBody>
          </Card>
        </aside>
      </div>
    </div>
  )
}
