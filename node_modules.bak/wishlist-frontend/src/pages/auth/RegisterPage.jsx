import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { UserRound, Building2 } from 'lucide-react'
import api from '../../lib/api'
import { registerSchema } from '../../lib/schemas'
import { useAuthStore } from '../../store/authStore'
import AuthShell from './AuthShell'
import { Input, Select } from '../../components/ui/Input'
import Button from '../../components/ui/Button'
import { cn } from '../../lib/utils'

export default function RegisterPage() {
  const navigate = useNavigate()
  const setAuth = useAuthStore((s) => s.setAuth)
  const { register, handleSubmit, watch, setValue, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(registerSchema),
    defaultValues: { role: 'buyer', city: '', state: '' },
  })
  const role = watch('role')

  const onSubmit = async (values) => {
    try {
      const payload = {
        name: values.name,
        email: values.email,
        password: values.password,
        role: values.role,
        city: values.city,
        state: values.state,
        ...(values.role === 'dealer'
          ? {
              phone: values.phone,
              businessName: values.businessName,
              address: { line1: values.addressLine1, city: values.city, state: values.state, pincode: values.pincode },
            }
          : {}),
      }
      const res = await api.post('/auth/register', payload)
      setAuth(res.data.user, res.data.token)
      toast.success('Account created. Welcome to Wishlist!')
      navigate(values.role === 'dealer' ? '/dealer' : '/app', { replace: true })
    } catch (err) {
      const details = err.response?.data?.details
      toast.error(details?.[0] ? `${details[0].field}: ${details[0].messages[0]}` : err.response?.data?.message || 'Could not create account')
    }
  }

  return (
    <AuthShell
      eyebrow="Get started"
      title="Create your account"
      description="Buyers join groups for free. Dealers verify once, then quote."
      footer={<>Already have an account? <Link to="/login" className="font-semibold text-accent-dark hover:underline">Sign in</Link></>}
    >
      <div className="mb-6 grid grid-cols-2 gap-2 rounded-xl bg-canvas p-1">
        {[
          { value: 'buyer', label: 'I’m buying', icon: UserRound },
          { value: 'dealer', label: 'I’m a dealer', icon: Building2 },
        ].map(({ value, label, icon: Icon }) => (
          <button key={value} type="button" onClick={() => setValue('role', value)} className={cn('flex items-center justify-center gap-2 rounded-lg py-2.5 text-xs font-semibold transition', role === value ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink')}>
            <Icon className="h-4 w-4" /> {label}
          </button>
        ))}
      </div>
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <Input label="Full name" placeholder="Your name" {...register('name')} error={errors.name?.message} />
        <Input label="Email address" type="email" placeholder="you@example.com" {...register('email')} error={errors.email?.message} />
        <Input label="Password" type="password" placeholder="At least 8 characters, with a number" {...register('password')} error={errors.password?.message} />
        <div className="grid grid-cols-2 gap-3">
          <Input label="City" placeholder="Mumbai" {...register('city')} error={errors.city?.message} />
          <Input label="State" placeholder="Maharashtra" {...register('state')} error={errors.state?.message} />
        </div>
        {role === 'dealer' && (
          <div className="space-y-4 rounded-xl border border-line bg-canvas/60 p-4">
            <p className="text-xs font-bold text-ink">Business details</p>
            <Input label="Business name" {...register('businessName')} error={errors.businessName?.message} placeholder="Enter your business name" />
            <Input label="Phone" {...register('phone')} error={errors.phone?.message} placeholder="Enter your phone number" />
            <Input label="Address line 1" {...register('addressLine1')} error={errors.addressLine1?.message} placeholder="Enter address line 1" />
            <Input label="PIN code" {...register('pincode')} error={errors.pincode?.message} placeholder="Enter PIN code" />
            <p className="text-[11px] text-muted">You'll upload verification documents in the dealer portal after signing up.</p>
          </div>
        )}
        <Button type="submit" className="w-full" size="lg" loading={isSubmitting}>Create account</Button>
      </form>
    </AuthShell>
  )
}
