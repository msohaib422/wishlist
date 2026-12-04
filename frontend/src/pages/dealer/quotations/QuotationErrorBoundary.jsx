import { Component } from 'react'
import { AlertTriangle, RefreshCw } from 'lucide-react'
import Button from '../../../components/ui/Button'

/**
 * Quotation-specific guard: a malformed record or render bug must never take
 * down the whole Dealer Portal. Resettable so recovery needs no page refresh.
 */
export default class QuotationErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { error: null }
  }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, info) {
    // Deliberate, visible diagnostic — never a silent catch block.
    console.error('Quotation view failed to render:', error, info?.componentStack)
  }

  reset = () => this.setState({ error: null })

  render() {
    if (this.state.error) {
      return (
        <div className="mx-auto my-8 max-w-lg rounded-2xl border border-danger/25 bg-danger/5 p-6 text-center">
          <AlertTriangle className="mx-auto h-7 w-7 text-danger" />
          <p className="mt-3 text-sm font-bold text-ink">This quotation view could not be displayed</p>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            Your quotation data is safe and unchanged. Try again, or close this view and continue working.
          </p>
          <div className="mt-4 flex justify-center gap-2">
            <Button variant="outline" size="sm" onClick={this.reset}><RefreshCw className="h-4 w-4" /> Try again</Button>
            {this.props.onClose && <Button variant="ghost" size="sm" onClick={this.props.onClose}>Close view</Button>}
          </div>
        </div>
      )
    }
    return this.props.children
  }
}
