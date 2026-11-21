import * as Dialog from '@radix-ui/react-dialog'
import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { cn } from '../../lib/utils'
import Button from './Button'

export function Modal({ open, onOpenChange, title, description, children, footer, size = 'md', dismissible = false, onClose }) {
  const widths = { sm: 'max-w-sm', md: 'max-w-lg', lg: 'max-w-2xl', xl: 'max-w-4xl' }
  const [internalOpen, setInternalOpen] = useState(open)
  useEffect(() => { setInternalOpen(open) }, [open])
  const handleClose = () => {
    setInternalOpen(false)
    onClose?.()
    onOpenChange?.(false)
  }
  const handleOpenChange = (v) => {
    if (!v) handleClose()
    else onOpenChange?.(v)
  }
  return (
    <Dialog.Root open={internalOpen} onOpenChange={dismissible ? handleOpenChange : () => {}}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-ink/50 backdrop-blur-sm data-[state=open]:animate-fade-up" />
        <Dialog.Content
          className={cn('fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl bg-surface shadow-2xl focus:outline-none', widths[size])}
          onPointerDownOutside={(e) => { if (!dismissible) e.preventDefault() }}
          onEscapeKeyDown={(e) => { if (!dismissible) e.preventDefault() }}
        >
          <div className="flex items-start justify-between gap-4 border-b border-line px-6 py-4">
            <div>
              <Dialog.Title className="text-base font-bold text-ink">{title}</Dialog.Title>
              {description && <Dialog.Description className="mt-1 text-xs text-muted">{description}</Dialog.Description>}
            </div>
            <Dialog.Close asChild>
              <button type="button" onClick={handleClose} className="rounded-lg p-1.5 text-muted transition hover:bg-canvas hover:text-ink" aria-label="Close">
                <X className="h-5 w-5" />
              </button>
            </Dialog.Close>
          </div>
          <div className="px-6 py-5">{children}</div>
          {footer && <div className="flex justify-end gap-2 border-t border-line bg-canvas/60 px-6 py-4">{footer}</div>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

export function ConfirmDialog({ open, onOpenChange, title = 'Are you sure?', description, confirmLabel = 'Confirm', onConfirm, loading, destructive = false }) {
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button variant={destructive ? 'danger' : 'primary'} loading={loading} onClick={onConfirm}>{confirmLabel}</Button>
        </>
      }
    >
      <p className="text-sm text-muted">{description}</p>
    </Modal>
  )
}
