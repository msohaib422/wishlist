import { useState } from 'react'
import * as DropdownMenu from '@radix-ui/react-dropdown-menu'
import { MoreHorizontal, Eye, Pencil, Ban, Trash2 } from 'lucide-react'
import { cn } from '../../../lib/utils'

/**
 * Compact keyboard/touch-accessible actions menu.
 * Destructive actions are visually distinct; menus close on select.
 */
export default function GroupActionsMenu({ group, onView, onEdit, onDelete, onForceCancel, disabled }) {
  const [open, setOpen] = useState(false)
  const name = group.title || 'group'

  const itemClass =
    'flex cursor-pointer select-none items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium text-ink-soft outline-none transition data-[highlighted]:bg-canvas data-[highlighted]:text-ink data-[disabled]:cursor-not-allowed data-[disabled]:opacity-40'
  const dangerClass =
    'flex cursor-pointer select-none items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium text-danger outline-none transition data-[highlighted]:bg-danger/10 data-[disabled]:cursor-not-allowed data-[disabled]:opacity-40'

  const canCancel = !['completed', 'cancelled', 'no_deal', 'expired'].includes(group.status)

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
            Group actions
          </DropdownMenu.Label>
          <DropdownMenu.Item className={itemClass} onSelect={() => onView?.(group)}>
            <Eye className="h-4 w-4" /> View details
          </DropdownMenu.Item>
          <DropdownMenu.Item className={itemClass} onSelect={() => onEdit?.(group)}>
            <Pencil className="h-4 w-4" /> Edit group
          </DropdownMenu.Item>
          <DropdownMenu.Separator className="my-1.5 h-px bg-line" />
          <DropdownMenu.Item className={dangerClass} disabled={!canCancel} onSelect={() => onForceCancel?.(group)}>
            <Ban className="h-4 w-4" /> Force cancel
          </DropdownMenu.Item>
          <DropdownMenu.Item className={dangerClass} onSelect={() => onDelete?.(group)}>
            <Trash2 className="h-4 w-4" /> Delete group
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}
