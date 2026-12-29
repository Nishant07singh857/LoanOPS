'use client'

import { AlertTriangle, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export interface QueryErrorProps {
  title: string
  description?: string
  onRetry?: () => void
  compact?: boolean
  className?: string
}

/**
 * Shared failed-query state. A failed request must never look like an
 * empty result: pages render this (with a retry that re-runs the same
 * query) instead of falling through to their empty state.
 */
export function QueryError({
  title,
  description = 'Please check your connection and try again.',
  onRetry,
  compact = false,
  className,
}: QueryErrorProps) {
  return (
    <div
      role="alert"
      className={cn(
        'flex flex-col items-center justify-center text-center',
        compact ? 'gap-2 px-4 py-6' : 'gap-3 px-4 py-10',
        className,
      )}
    >
      <div className="flex h-11 w-11 items-center justify-center rounded-full bg-destructive/10 text-destructive-text">
        <AlertTriangle className="h-5 w-5" aria-hidden="true" />
      </div>
      <div>
        <p className="text-sm font-semibold">{title}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
      </div>
      {onRetry && (
        <Button type="button" variant="outline" size="sm" className="min-h-[44px] px-4" onClick={onRetry}>
          <RefreshCw className="h-4 w-4" aria-hidden="true" /> Retry
        </Button>
      )}
    </div>
  )
}
