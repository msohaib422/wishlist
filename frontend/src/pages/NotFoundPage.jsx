import { Link } from 'react-router-dom'
import Logo from '../components/Logo'
import Button from '../components/ui/Button'

export default function NotFoundPage() {
  return (
    <div className="grid min-h-screen place-items-center bg-surface px-4 text-center">
      <div>
        <Logo />
        <p className="mt-10 text-8xl font-black text-canvas">404</p>
        <h1 className="mt-2 text-2xl font-extrabold text-ink">This page took a wrong turn</h1>
        <p className="mx-auto mt-2 max-w-sm text-sm text-muted">The page you're looking for doesn't exist or has been moved.</p>
        <Link to="/" className="mt-6 inline-block"><Button>Back to home</Button></Link>
      </div>
    </div>
  )
}
