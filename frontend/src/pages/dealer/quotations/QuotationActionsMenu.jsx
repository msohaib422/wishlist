import { useState } from 'react'
import * as DropdownMenu from '@radix-ui/react-dropdown-menu'
import {
  Ban, ExternalLink, Eye, History, MoreHorizontal, Pencil, Trash2,
} from 'lucide-react'
import { cn } from '../../../lib/utils'
import { deletionRule, revisionRule, withdrawalRule } from './shared'

const itemClass = 'flex cursor-pointer select-none items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium text-ink-soft outline-none transition data-[highlighted]:bg-canvas data-[highlighted]:text-ink data-[disabled]:cursor-not-allowed data-[disabled]:opacity-40'
const dangerClass = 'flex cursor-pointer select-none items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium text-danger outline-none transition data-[highlighted]:bg-danger/10 data-[disabled]:cursor-not-allowed data-[disabled]:opacity-40'

export default function QuotationActionsMenu({ offer, onView, onHistory, onRevise, onWithdraw, onDelete }) {
  const [open, setOpen] = useState(false)
  const revise = revisionRule(offer)
  const withdraw = withdrawalRule(offer)
  const deletion = deletionRule(offer)
  const groupId = offer?.group?._id || offer?.group

  return (
    <DropdownMenu.Root open={open} onOpenChange={setOpen}>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          aria-label={`Actions for quotation ${offer?.reference || ''}`}
          onClick={(e) => e.stopPropagation()}
          className={cn('grid h-8 w-8 place-items-center rounded-lg border border-transparent text-muted transition hover:border-line hover:bg-canvas hover:text-ink', open && 'border-line bg-canvas text-ink')}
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
          onClick={(e) => e.stopPropagation()}
          onCloseAutoFocus={(e) => e.preventDefault()}
          style={{ maxHeight: 'var(--radix-dropdown-menu-content-available-height, 80vh)' }}
          className="z-[100] max-h-[80vh] min-w-[220px] overflow-y-auto rounded-xl border border-line bg-surface p-1.5 shadow-xl shadow-ink/10"
        >
          <DropdownMenu.Label className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wide text-muted">Quotation actions</DropdownMenu.Label>
          <DropdownMenu.Item className={itemClass} onSelect={() => onView?.(offer)}><Eye className="h-4 w-4" /> View details</DropdownMenu.Item>
          <DropdownMenu.Item className={itemClass} onSelect={() => onHistory?.(offer)}><History className="h-4 w-4" /> Version history</DropdownMenu.Item>
          <DropdownMenu.Separator className="my-1.5 h-px bg-line" />
          <DropdownMenu.Item className={itemClass} disabled={!revise.allowed} onSelect={() => onRevise?.(offer)}>
            <Pencil className="h-4 w-4" /> Revise quotation
          </DropdownMenu.Item>
          {!revise.allowed && <DropdownMenu.Label className="max-w-[220px] px-3 pb-1.5 text-[10px] leading-snug text-muted">Revision unavailable: {revise.reason}</DropdownMenu.Label>}
          <DropdownMenu.Item className={dangerClass} disabled={!withdraw.allowed} onSelect={() => onWithdraw?.(offer)}>
            <Ban className="h-4 w-4" /> Withdraw quotation
          </DropdownMenu.Item>
          {!withdraw.allowed && <DropdownMenu.Label className="max-w-[220px] px-3 pb-1.5 text-[10px] leading-snug text-muted">Withdrawal unavailable: {withdraw.reason}</DropdownMenu.Label>}
          <DropdownMenu.Item className={dangerClass} disabled={!deletion.allowed} onSelect={() => onDelete?.(offer)}>
            <Trash2 className="h-4 w-4" /> Delete quotation
          </DropdownMenu.Item>
          {!deletion.allowed && <DropdownMenu.Label className="max-w-[220px] px-3 pb-1.5 text-[10px] leading-snug text-muted">Delete unavailable: {deletion.reason}</DropdownMenu.Label>}
          <DropdownMenu.Separator className="my-1.5 h-px bg-line" />
          {groupId && (
            <DropdownMenu.Item className={itemClass} onSelect={() => window.open(`/groups/${groupId}`, '_blank', 'noopener,noreferrer')}>
              <ExternalLink className="h-4 w-4" /> View related group
            </DropdownMenu.Item>
          )}
          <DropdownMenu.Item className={itemClass} onSelect={() => window.open('/dealer/groups', '_blank', 'noopener,noreferrer')}>
            <ExternalLink className="h-4 w-4" /> Browse opportunities
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}
