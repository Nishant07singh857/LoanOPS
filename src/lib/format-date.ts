/**
 * Shared Indian-English date formatting.
 *
 * These helpers replace the per-page fmtDate copies that had drifted
 * apart (some rendered "Invalid Date", some omitted the year, one
 * returned an empty string). One shape everywhere:
 * - formatDateIN:      05 Dec 2026
 * - formatDateLongIN:  05 December 2026
 * - formatDateShortIN: 05 Dec
 * - formatDateTimeIN:  05 Dec 2026, 02:30 pm (en-IN locale rendering)
 * Missing or unparseable input renders an em dash, never "Invalid Date".
 */

type DateInput = string | number | Date | null | undefined

function parseDate(value: DateInput): Date | null {
  if (value == null || value === '') return null
  const date = value instanceof Date ? value : new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

export function formatDateIN(value: DateInput): string {
  const date = parseDate(value)
  if (!date) return '—'
  return date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}

export function formatDateLongIN(value: DateInput): string {
  const date = parseDate(value)
  if (!date) return '—'
  return date.toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' })
}

export function formatDateShortIN(value: DateInput): string {
  const date = parseDate(value)
  if (!date) return '—'
  return date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })
}

export function formatDateTimeIN(value: DateInput): string {
  const date = parseDate(value)
  if (!date) return '—'
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function formatDateTimeShortIN(value: DateInput): string {
  const date = parseDate(value)
  if (!date) return '—'
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function formatTimeIN(value: DateInput): string {
  const date = parseDate(value)
  if (!date) return '—'
  return date.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
}
