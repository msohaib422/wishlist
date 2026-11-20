import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { Eye, EyeOff, LogIn } from 'lucide-react'
import api from '../../lib/api'
import { loginSchema } from '../../lib/schemas'
import { useAuthStore } from '../../store/authStore'
import AuthShell from './AuthShell'
import { Input } from '../../components/ui/Input'
import Button from '../../components/ui/Button'

export default function LoginPage() {
  const navigate = useNavigate()
  const setAuth = useAuthStore((s) => s.setAuth)
  const [show, setShow] = useState(false)
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(loginSchema) })

  const onSubmit = async (values) => {
    try {
      const res = await api.post('/auth/login', values)
      setAuth(res.data.user, res.data.token)
      toast.success(`Welcome back, ${res.data.user.name.split(' ')[0]}!`)
      navigate(res.data.user.role === 'admin' ? '/admin' : res.data.user.role === 'dealer' ? '/dealer' : '/app', { replace: true })
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not sign in')
    }
  }

  return (
    <AuthShell
      eyebrow="Welcome back"
      title="Sign in to Wishlist"
      description="Continue where you left off."
      footer={<>New here? <Link to="/register" className="font-semibold text-accent-dark hover:underline">Create an account</Link></>}
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <Input label="Email address" type="email" placeholder="you@example.com" {...register('email')} error={errors.email?.message} />
        <div className="relative">
          <Input label="Password" type={show ? 'text' : 'password'} placeholder="••••••••" {...register('password')} error={errors.password?.message} className="pr-11" />
          <button type="button" onClick={() => setShow((v) => !v)} className="absolute right-3 top-[38px] text-muted hover:text-ink" aria-label="Toggle password visibility">
            {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>
        <div className="flex justify-end"><Link to="/forgot-password" className="text-xs font-semibold text-accent-dark hover:underline">Forgot password?</Link></div>
        <Button type="submit" className="w-full" size="lg" loading={isSubmitting}><LogIn className="h-4 w-4" /> Sign in</Button>
      </form>
      <div className="mt-6 rounded-xl border border-line bg-canvas p-3 text-[11px] text-muted">
        <p className="font-bold text-ink">Demo accounts (after seeding)</p>
        <p className="mt-1">Buyer: aarav@example.com / Buyer@1234</p>
        <p>Dealer: dealer@example.com / Dealer@1234</p>
        <p>Admin: admin@wishlist.in / Admin@1234</p>
      </div>
    </AuthShell>
  )
}
