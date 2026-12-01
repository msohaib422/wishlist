import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import api from '../../lib/api'
import { resetSchema } from '../../lib/schemas'
import AuthShell from './AuthShell'
import { Input } from '../../components/ui/Input'
import Button from '../../components/ui/Button'

export default function ResetPasswordPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(resetSchema),
    defaultValues: { token: params.get('token') || '' },
  })
  const onSubmit = async (values) => {
    try {
      await api.post('/auth/reset-password', values)
      toast.success('Password reset. Please sign in.')
      navigate('/login')
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not reset password')
    }
  }
  return (
    <AuthShell eyebrow="Account recovery" title="Choose a new password" description="Use at least 8 characters, including a letter and a number." footer={<Link to="/login" className="font-semibold text-accent-dark hover:underline">Back to sign in</Link>}>
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <input type="hidden" {...register('token')} />
        <Input label="New password" type="password" {...register('password')} error={errors.password?.message || errors.token?.message} placeholder="Enter your new password" />
        <Button type="submit" className="w-full" size="lg" loading={isSubmitting}>Reset password</Button>
      </form>
    </AuthShell>
  )
}
