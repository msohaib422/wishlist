import { useEffect, useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Camera, ShieldCheck, LockKeyhole, Upload, Pencil, X } from 'lucide-react'
import { toast } from 'sonner'
import api from '../../lib/api'
import { useAuthStore } from '../../store/authStore'
import { PageHeader } from '../../components/ui/Misc'
import { Card, CardHeader, CardBody } from '../../components/ui/Card'
import { Input } from '../../components/ui/Input'
import Button from '../../components/ui/Button'
import { initials } from '../../lib/utils'

const IMAGE_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp']
const MAX_IMAGE_SIZE = 5 * 1024 * 1024

const profileSchema = z.object({
  name: z.string().trim().min(2, 'Enter at least 2 characters').max(120, 'Name is too long'),
  phone: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
})
const passwordSchema = z.object({
  currentPassword: z.string().min(1, 'Enter your current password'),
  newPassword: z.string().min(8, 'Use at least 8 characters for your new password'),
})

function validateImage(file, label) {
  if (!IMAGE_TYPES.includes(file.type)) {
    toast.error(`${label} must be JPG, JPEG, PNG, or WEBP`)
    return false
  }
  if (file.size > MAX_IMAGE_SIZE) {
    toast.error(`${label} must be smaller than 5MB`)
    return false
  }
  return true
}

function Detail({ label, value }) {
  return (
    <div>
      <p className="text-xs font-medium text-muted">{label}</p>
      <p className="mt-1 text-sm font-semibold text-ink">{value || '—'}</p>
    </div>
  )
}

export default function ProfilePage() {
  const { user, updateUser } = useAuthStore()
  const queryClient = useQueryClient()
  const isAdmin = user?.role === 'admin'
  const [editing, setEditing] = useState(false)
  const [avatar, setAvatar] = useState(null)
  const [cnicFile, setCnicFile] = useState(null)
  const profileForm = useForm({
    resolver: zodResolver(profileSchema),
    defaultValues: { name: user?.name || '', phone: user?.phone || '', city: user?.city || '', state: user?.state || '' },
  })
  const passwordForm = useForm({ resolver: zodResolver(passwordSchema) })

  const avatarPreview = useMemo(() => (avatar ? URL.createObjectURL(avatar) : null), [avatar])
  const cnicPreview = useMemo(() => (!isAdmin && cnicFile ? URL.createObjectURL(cnicFile) : null), [cnicFile, isAdmin])

  useEffect(() => {
    if (!editing) {
      profileForm.reset({ name: user?.name || '', phone: user?.phone || '', city: user?.city || '', state: user?.state || '' })
    }
  }, [user, editing, profileForm])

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
      if (cnicFile && !isAdmin) {
        const form = new FormData()
        form.append('file', cnicFile)
        form.append('folder', 'cnic')
        const uploaded = await api.post('/upload/image', form, { headers: { 'Content-Type': 'multipart/form-data' } })
        cnicData = { url: uploaded.data.url, publicId: uploaded.data.publicId }
      }
      return api.patch('/auth/profile', { ...values, ...(avatarData ? { avatar: avatarData } : {}), ...(cnicData ? { cnicImage: cnicData } : {}) })
    },
    onSuccess: (res) => {
      updateUser(res.data.user)
      queryClient.invalidateQueries()
      toast.success('Profile updated successfully')
      setAvatar(null)
      setCnicFile(null)
      setEditing(false)
    },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not update profile'),
  })

  const changePassword = useMutation({
    mutationFn: (values) => api.post('/auth/change-password', values),
    onSuccess: () => { passwordForm.reset(); toast.success('Password changed successfully') },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not change password'),
  })

  const onAvatarChange = (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (!validateImage(file, 'Profile picture')) { e.target.value = ''; return }
    setAvatar(file)
  }
  const onCnicChange = (e) => {
    if (isAdmin) return
    const file = e.target.files?.[0]
    if (!file) return
    if (!validateImage(file, 'CNIC picture')) { e.target.value = ''; return }
    setCnicFile(file)
  }

  const cancelEdit = () => {
    setAvatar(null)
    setCnicFile(null)
    profileForm.reset({ name: user?.name || '', phone: user?.phone || '', city: user?.city || '', state: user?.state || '' })
    setEditing(false)
  }

  const picture = avatarPreview || user?.avatar?.url

  return (
    <div>
      <PageHeader eyebrow="Account" title="Profile settings" description="Manage your personal details, profile picture, and security." />
      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          <Card>
            <CardHeader
              title="Profile information"
              subtitle="Your personal details and profile picture"
              action={editing
                ? <Button variant="ghost" size="sm" onClick={cancelEdit}><X className="h-4 w-4" /> Cancel</Button>
                : <Button variant="outline" size="sm" onClick={() => setEditing(true)}><Pencil className="h-4 w-4" /> Edit profile</Button>}
            />
            <CardBody>
              {!editing ? (
                <div className="space-y-5">
                  <div className="flex items-center gap-4">
                    {picture
                      ? <img src={picture} alt="Profile picture" className="h-20 w-20 shrink-0 rounded-2xl object-cover ring-1 ring-line" />
                      : <span className="grid h-20 w-20 shrink-0 place-items-center rounded-2xl bg-ink text-2xl font-bold text-white">{initials(user?.name)}</span>}
                    <div className="min-w-0">
                      <p className="truncate text-base font-bold text-ink">{user?.name}</p>
                      <p className="truncate text-xs text-muted">Profile picture {picture ? 'uploaded' : 'not set'}</p>
                    </div>
                  </div>
                  <div className="grid gap-5 border-t border-line pt-5 sm:grid-cols-2">
                    <Detail label="Full name" value={user?.name} />
                    <Detail label="Email address" value={user?.email} />
                    <Detail label="Phone" value={user?.phone} />
                    <Detail label="City" value={user?.city} />
                    <Detail label="State" value={user?.state} />
                  </div>
                  <p className="text-[11px] text-muted">Your email address is read-only and cannot be changed here.</p>
                </div>
              ) : (
                <form onSubmit={profileForm.handleSubmit((v) => saveProfile.mutate(v))} className="grid gap-4 sm:grid-cols-2">
                  <div className="sm:col-span-2 space-y-2">
                    <span className="block text-xs font-semibold text-ink-soft">Profile picture</span>
                    <div className="flex flex-wrap items-center gap-3">
                      {picture
                        ? <img src={picture} alt="Profile picture" className="h-16 w-16 rounded-2xl object-cover ring-1 ring-line" />
                        : <span className="grid h-16 w-16 place-items-center rounded-2xl bg-ink text-xl font-bold text-white">{initials(user?.name)}</span>}
                      <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-canvas px-3 py-2 text-xs font-semibold text-ink transition hover:bg-accent/10">
                        <Camera className="h-4 w-4" /> Change picture
                        <input type="file" accept="image/jpeg,image/jpg,image/png,image/webp" className="hidden" onChange={onAvatarChange} />
                      </label>
                    </div>
                    <p className="text-[11px] text-muted">JPG, JPEG, PNG or WEBP up to 5MB. Saved when you save changes.</p>
                    {avatar && <p className="text-[11px] text-accent-dark">{avatar.name} ready to upload</p>}
                  </div>
                  <div className="sm:col-span-2">
                    <Input label="Full name" {...profileForm.register('name')} error={profileForm.formState.errors.name?.message} placeholder="Enter your full name" />
                  </div>
                  <Input
                    label="Email address"
                    value={user?.email || ''}
                    readOnly
                    hint="Your email address cannot be changed here"
                    className="text-muted"
                  />
                  <Input label="Phone" {...profileForm.register('phone')} error={profileForm.formState.errors.phone?.message} placeholder="Enter your phone number" />
                  <Input label="City" {...profileForm.register('city')} error={profileForm.formState.errors.city?.message} placeholder="Enter your city" />
                  <Input label="State" {...profileForm.register('state')} error={profileForm.formState.errors.state?.message} placeholder="Enter your state" />
                  {!isAdmin && (
                    <div className="sm:col-span-2 space-y-2">
                      <span className="block text-xs font-semibold text-ink-soft">CNIC picture</span>
                      <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-line bg-canvas/60 p-3 transition hover:border-accent">
                        <Upload className="h-5 w-5 shrink-0 text-muted" />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold text-ink">Upload CNIC picture</p>
                          <p className="text-[11px] text-muted">JPG, JPEG, PNG, WEBP up to 5MB</p>
                        </div>
                        <input type="file" accept="image/jpeg,image/jpg,image/png,image/webp" className="hidden" onChange={onCnicChange} />
                      </label>
                      {(user?.cnicImage?.url || cnicPreview) && (
                        <img src={cnicPreview || user.cnicImage.url} alt="CNIC" className="h-32 w-full rounded-xl object-cover ring-1 ring-line" />
                      )}
                      {cnicFile && <p className="text-[11px] text-accent-dark">{cnicFile.name} ready to upload</p>}
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2 sm:col-span-2">
                    <Button type="submit" loading={saveProfile.isPending}>Save changes</Button>
                    <Button type="button" variant="ghost" onClick={cancelEdit}>Cancel</Button>
                  </div>
                </form>
              )}
            </CardBody>
          </Card>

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
