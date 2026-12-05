/**
 * Report CSV builder for the owner Reports page (/admin/reports).
 *
 * The downloaded file must mirror the on-screen report exactly:
 * - headers are the on-screen column labels (never raw API field names),
 * - money cells use the same ₹ formatter as the table cells
 *   (Indian digit grouping, exactly two decimals),
 * - statuses use the same display text as the on-screen badges,
 * - the totals lines match the totals shown in the preview footer.
 *
 * Output is RFC-4180 CSV (CRLF line endings, every cell quoted via
 * escapeCsvCell, which also neutralizes spreadsheet formula injection)
 * prefixed with a UTF-8 BOM so Excel renders ₹ and Indian names
 * correctly.
 */
import { escapeCsvCell } from '@/lib/csv'
import { formatPaiseToINR } from '@/lib/money'
import { formatStatus } from '@/components/ui/status-badge'

export interface ReportCsvColumn {
  header: string
  value: (row: any) => string
}

export interface ReportCsvTotal {
  label: string
  value: string
}

export interface ReportCsvDefinition {
  /** Slug used in the download filename, e.g. "loans-report". */
  fileSlug: string
  columns: ReportCsvColumn[]
  /** Totals lines appended after a blank separator line, mirroring the preview footer. */
  totals: (data: any) => ReportCsvTotal[]
}

const money = (v: unknown): string => formatPaiseToINR(v as any)
const text = (v: unknown): string => (v == null || v === '' ? '—' : String(v))
const status = (v: unknown): string => formatStatus(v as string)
// The payments table renders the method with underscores swapped for
// spaces (e.g. "BANK_TRANSFER" -> "BANK TRANSFER"); mirror it exactly.
const method = (v: unknown): string => (v == null ? '—' : String(v).replace('_', ' '))
// The PTP table renders the promise date in this exact en-IN shape.
const promiseDate = (v: unknown): string =>
  v == null
    ? '—'
    : new Date(v as string).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })

function totalsFrom(data: any, moneyTotals: Array<[string, string]>): ReportCsvTotal[] {
  const out: ReportCsvTotal[] = [{ label: 'Total records', value: String(data?.total ?? 0) }]
  for (const [label, key] of moneyTotals) {
    const raw = data?.[key]
    if (raw !== undefined && raw !== null && raw !== '') {
      out.push({ label, value: formatPaiseToINR(raw) })
    }
  }
  return out
}

export const REPORT_CSV_DEFINITIONS: Record<string, ReportCsvDefinition> = {
  loans: {
    fileSlug: 'loans-report',
    columns: [
      { header: 'Loan #', value: (r) => text(r.loanNumber) },
      { header: 'Candidate', value: (r) => text(r.candidateName) },
      { header: 'Agent', value: (r) => text(r.agent) },
      { header: 'Principal', value: (r) => money(r.principalAmount) },
      { header: 'Outstanding', value: (r) => money(r.outstandingPrincipal) },
      { header: 'Status', value: (r) => status(r.status) },
    ],
    totals: (data) =>
      totalsFrom(data, [
        ['Total Disbursed', 'totalDisbursed'],
        ['Total Outstanding', 'totalOutstanding'],
      ]),
  },
  applications: {
    fileSlug: 'applications-report',
    columns: [
      { header: 'App #', value: (r) => text(r.applicationNumber) },
      { header: 'Candidate', value: (r) => text(r.candidateName) },
      { header: 'Amount', value: (r) => money(r.principalAmount) },
      { header: 'Purpose', value: (r) => text(r.purpose) },
      { header: 'Status', value: (r) => status(r.status) },
    ],
    totals: (data) => totalsFrom(data, [['Total Principal', 'totalPrincipal']]),
  },
  payments: {
    fileSlug: 'payments-report',
    columns: [
      { header: 'Payment #', value: (r) => text(r.paymentNumber) },
      { header: 'Candidate', value: (r) => text(r.candidateName) },
      { header: 'Loan', value: (r) => text(r.loanNumber) },
      { header: 'Amount', value: (r) => money(r.amount) },
      { header: 'Method', value: (r) => method(r.method) },
      { header: 'Status', value: (r) => status(r.status) },
    ],
    totals: (data) => totalsFrom(data, [['Total Amount', 'totalAmount']]),
  },
  collections: {
    fileSlug: 'collections-report',
    columns: [
      { header: 'Loan', value: (r) => text(r.loanNumber) },
      { header: 'Candidate', value: (r) => text(r.candidateName) },
      { header: 'Recorded By', value: (r) => text(r.recordedBy) },
      { header: 'Amount', value: (r) => money(r.amount) },
      { header: 'Status', value: (r) => status(r.status) },
    ],
    totals: (data) => totalsFrom(data, [['Total Amount', 'totalAmount']]),
  },
  ptps: {
    fileSlug: 'ptp-report',
    columns: [
      { header: 'Loan', value: (r) => text(r.loanNumber) },
      { header: 'Candidate', value: (r) => text(r.candidateName) },
      { header: 'Promised', value: (r) => money(r.promisedAmount) },
      { header: 'Promise Date', value: (r) => promiseDate(r.promiseDate) },
      { header: 'Status', value: (r) => status(r.status) },
    ],
    totals: (data) => totalsFrom(data, [['Total Promised', 'totalPromised']]),
  },
}

export function buildReportCsv(def: ReportCsvDefinition, data: any): string {
  const items: any[] = Array.isArray(data?.items) ? data.items : []
  const lines: string[] = [
    def.columns.map((c) => escapeCsvCell(c.header)).join(','),
    ...items.map((row) => def.columns.map((c) => escapeCsvCell(c.value(row))).join(',')),
  ]
  const totals = def.totals(data)
  if (totals.length > 0) {
    lines.push('')
    for (const t of totals) {
      lines.push([escapeCsvCell(t.label), escapeCsvCell(t.value)].join(','))
    }
  }
  return '\uFEFF' + lines.join('\r\n') + '\r\n'
}

/**
 * Download filename: <report-slug>-<from>-to-<to>-<yyyymmdd-hhmm>.csv
 * (dates are yyyy-mm-dd; "all-time" when a bound is missing). Sanitised:
 * lowercase alphanumerics and dashes only, no spaces.
 */
export function reportCsvFilename(
  def: ReportCsvDefinition,
  from: Date | null,
  to: Date | null,
  now: Date = new Date(),
): string {
  const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : 'all-time')
  const pad = (n: number) => String(n).padStart(2, '0')
  const stamp =
    `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}` +
    `-${pad(now.getHours())}${pad(now.getMinutes())}`
  const raw = `${def.fileSlug}-${day(from)}-to-${day(to)}-${stamp}.csv`
  return raw.toLowerCase().replace(/[^a-z0-9.-]+/g, '-')
}
