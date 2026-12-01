import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { Mail } from 'lucide-react'
import api from '../../lib/api'
import { forgotSchema } from '../../lib/schemas'
import AuthShell from './AuthShell'
import { Input } from '../../components/ui/Input'
import Button from '../../components/ui/Button'

export default function ForgotPasswordPage() {
  const [sent, setSent] = useState(false)
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(forgotSchema) })
  const onSubmit = async (values) => {
    try {
      const res = await api.post('/auth/forgot-password', values)
      setSent(true)
      toast.success(res.message)
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not send reset link')
    }
  }
  return (
    <AuthShell eyebrow="Account recovery" title="Reset your password" description="We'll email you a secure, one-hour reset link." footer={<Link to="/login" className="font-semibold text-accent-dark hover:underline">Back to sign in</Link>}>
      {sent ? (
        <div className="rounded-2xl border border-success/20 bg-success/5 p-6 text-center">
          <Mail className="mx-auto h-8 w-8 text-success" />
          <p className="mt-3 text-sm font-bold text-ink">Check your inbox</p>
          <p className="mt-1 text-xs text-muted">If that email is registered, a reset link is on its way.</p>
        </div>
      ) : (
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <Input label="Email address" type="email" placeholder="you@example.com" {...register('email')} error={errors.email?.message} />
          <Button type="submit" className="w-full" size="lg" loading={isSubmitting}>Send reset link</Button>
        </form>
      )}
    </AuthShell>
  )
}
