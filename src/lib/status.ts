/**
 * Shared enum/status display labels.
 *
 * One wording for the same value everywhere — on screen, in Excel
 * exports, and in notifications. Previously the badge component, the
 * report workbook builder, and several pages each carried their own
 * underscore-replacement copy (two of them replaced only the first
 * underscore, so multi-word values rendered half-formatted).
 */

export function formatStatus(status?: string | null): string {
  if (!status) return '—'
  return status
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase())
}

/** Same label shape for non-status enums (methods, ledger types, …). */
export const formatEnumLabel = formatStatus
