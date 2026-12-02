import { useState } from 'react'
import * as DropdownMenu from '@radix-ui/react-dropdown-menu'
import { MoreHorizontal, Eye, Pencil, Check, X, Trash2 } from 'lucide-react'
import { cn } from '../../../lib/utils'

/**
 * Compact keyboard/touch-accessible actions menu for review moderation.
 * Mirrors the Admin → Groups actions menu: same trigger, sizing and dropdown styling.
 * Destructive actions are visually distinct; menus close on select.
 */
export default function ReviewActionsMenu({ review, onView, onEdit, onAccept, onReject, onDelete, disabled }) {
  const [open, setOpen] = useState(false)
  const name = review.title || `${review.targetType || 'review'} review`
  // Existing statuses: 'pending' shows both, 'approved' hides Accept, 'rejected' hides Reject.
  const showAccept = review.status !== 'approved'
  const showReject = review.status !== 'rejected'

  const itemClass =
    'flex cursor-pointer select-none items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium text-ink-soft outline-none transition data-[highlighted]:bg-canvas data-[highlighted]:text-ink data-[disabled]:cursor-not-allowed data-[disabled]:opacity-40'
  const dangerClass =
    'flex cursor-pointer select-none items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium text-danger outline-none transition data-[highlighted]:bg-danger/10 data-[disabled]:cursor-not-allowed data-[disabled]:opacity-40'

  return (
    <DropdownMenu.Root open={open} onOpenChange={setOpen}>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          disabled={disabled}
          aria-label={`Actions for ${name}`}
          onClick={(e) => e.stopPropagation()}
          className={cn(
            'grid h-8 w-8 place-items-center rounded-lg border border-transparent text-muted transition hover:border-line hover:bg-canvas hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-40',
            open && 'border-line bg-canvas text-ink'
          )}
        >
          <MoreHorizontal className="h-4 w-4" />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          side="bottom"
          sideOffset={6}
          collisionPadding={8}
          avoidCollisions
          sticky="always"
          hideWhenDetached={false}
          onClick={(e) => e.stopPropagation()}
          onCloseAutoFocus={(e) => e.preventDefault()}
          style={{ maxHeight: 'var(--radix-dropdown-menu-content-available-height, 80vh)' }}
          className="z-[100] min-w-[190px] overflow-y-auto rounded-xl border border-line bg-surface p-1.5 shadow-xl shadow-ink/10"
        >
          <DropdownMenu.Label className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wide text-muted">
            Review actions
          </DropdownMenu.Label>
          <DropdownMenu.Item className={itemClass} onSelect={() => onView?.(review)}>
            <Eye className="h-4 w-4" /> View details
          </DropdownMenu.Item>
          <DropdownMenu.Item className={itemClass} onSelect={() => onEdit?.(review)}>
            <Pencil className="h-4 w-4" /> Edit review
          </DropdownMenu.Item>
          <DropdownMenu.Separator className="my-1.5 h-px bg-line" />
          {showAccept && (
            <DropdownMenu.Item className={itemClass} onSelect={() => onAccept?.(review)}>
              <Check className="h-4 w-4" /> Accept review
            </DropdownMenu.Item>
          )}
          {showReject && (
            <DropdownMenu.Item className={dangerClass} onSelect={() => onReject?.(review)}>
              <X className="h-4 w-4" /> Reject review
            </DropdownMenu.Item>
          )}
          <DropdownMenu.Item className={dangerClass} onSelect={() => onDelete?.(review)}>
            <Trash2 className="h-4 w-4" /> Delete review
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}
