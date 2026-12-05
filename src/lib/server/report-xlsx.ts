/**
 * Excel (.xlsx) builder for the owner Reports page (/admin/reports).
 *
 * The owner asked for real Excel files in proper format — not values
 * dumped as text. So this builder produces a formatted workbook:
 * - a title row (report name, bold, brand deep-green) + a subtitle row
 *   with the applied date range and generation time,
 * - a header row with the on-screen column labels, bold ivory text on
 *   the brand deep-green (#0A3D2C) fill, frozen together with the title,
 * - per-column widths (no Excel defaults),
 * - TYPED cells: money is a real number (rupees) with an Indian-format
 *   ₹ currency number format so staff can SUM it in Excel, dates are
 *   real Date cells with dd-mmm-yyyy applied, counts are numbers,
 *   text stays text — exactly the values the on-screen report shows,
 * - a bold totals block matching the preview footer's totals.
 *
 * Data comes from the same payload GET /api/owner/reports already
 * computed for the on-screen preview (same query, same filters) — this
 * module only formats it, it never queries.
 */
import ExcelJS from 'exceljs'

const BRAND_GREEN = 'FF0A3D2C'
const IVORY = 'FFFAF7F0'
const GREY_TEXT = 'FF5F6B64'

/** ₹ with Indian digit grouping, two decimals — a number format, so the
 *  underlying cell stays a summable number. */
export const INR_NUMBER_FORMAT = '[$₹-hi-IN]#,##0.00'
export const DATE_NUMBER_FORMAT = 'dd-mmm-yyyy'
export const COUNT_NUMBER_FORMAT = '#,##0'

type CellKind = 'text' | 'money' | 'date'

interface XlsxColumn {
  header: string
  width: number
  kind: CellKind
  value: (row: any) => unknown
}

interface XlsxTotal {
  label: string
  /** 1-based column the value lands in (money totals sit under their column). */
  column: number
  kind: 'money' | 'count'
  value: (data: any) => number | null
}

export interface ReportXlsxDefinition {
  /** Worksheet name (Excel rules: ≤31 chars, none of \ / ? * [ ] :). */
  sheetName: string
  title: string
  fileSlug: string
  columns: XlsxColumn[]
  totals: XlsxTotal[]
}

/** Paise (string/number from the API payload) -> rupees as a real number. */
const rupees = (v: unknown): number | null => {
  if (v == null || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n / 100 : null
}
const paiseTotal = (key: string) => (data: any): number | null => rupees(data?.[key])
const text = (v: unknown): string => (v == null || v === '' ? '—' : String(v))
// Mirrors formatStatus in src/components/ui/status-badge.tsx (the text
// the on-screen badges show).
const statusText = (v: unknown): string => {
  if (!v) return '—'
  return String(v)
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase())
}
// The payments table renders the method with underscores swapped for spaces.
const methodText = (v: unknown): string => (v == null ? '—' : String(v).replace('_', ' '))
const dateCell = (v: unknown): Date | null => {
  if (v == null) return null
  const d = v instanceof Date ? v : new Date(v as string)
  return Number.isNaN(d.getTime()) ? null : d
}

const totalRecords: XlsxTotal = {
  label: 'Total Records',
  column: 2,
  kind: 'count',
  value: (data) => (data?.total == null ? null : Number(data.total)),
}

export const REPORT_XLSX_DEFINITIONS: Record<string, ReportXlsxDefinition> = {
  loans: {
    sheetName: 'Loans Report',
    title: 'Loans Report',
    fileSlug: 'loans-report',
    columns: [
      { header: 'Loan #', width: 16, kind: 'text', value: (r) => text(r.loanNumber) },
      { header: 'Candidate', width: 26, kind: 'text', value: (r) => text(r.candidateName) },
      { header: 'Agent', width: 22, kind: 'text', value: (r) => text(r.agent) },
      { header: 'Principal', width: 16, kind: 'money', value: (r) => rupees(r.principalAmount) },
      { header: 'Outstanding', width: 16, kind: 'money', value: (r) => rupees(r.outstandingPrincipal) },
      { header: 'Status', width: 18, kind: 'text', value: (r) => statusText(r.status) },
    ],
    totals: [
      totalRecords,
      { label: 'Total Disbursed', column: 4, kind: 'money', value: paiseTotal('totalDisbursed') },
      { label: 'Total Outstanding', column: 5, kind: 'money', value: paiseTotal('totalOutstanding') },
    ],
  },
  applications: {
    sheetName: 'Applications Report',
    title: 'Applications Report',
    fileSlug: 'applications-report',
    columns: [
      { header: 'App #', width: 14, kind: 'text', value: (r) => text(r.applicationNumber) },
      { header: 'Candidate', width: 26, kind: 'text', value: (r) => text(r.candidateName) },
      { header: 'Amount', width: 16, kind: 'money', value: (r) => rupees(r.principalAmount) },
      { header: 'Purpose', width: 34, kind: 'text', value: (r) => text(r.purpose) },
      { header: 'Status', width: 18, kind: 'text', value: (r) => statusText(r.status) },
    ],
    totals: [
      totalRecords,
      { label: 'Total Principal', column: 3, kind: 'money', value: paiseTotal('totalPrincipal') },
    ],
  },
  payments: {
    sheetName: 'Payments Report',
    title: 'Payments Report',
    fileSlug: 'payments-report',
    columns: [
      { header: 'Payment #', width: 16, kind: 'text', value: (r) => text(r.paymentNumber) },
      { header: 'Candidate', width: 26, kind: 'text', value: (r) => text(r.candidateName) },
      { header: 'Loan', width: 16, kind: 'text', value: (r) => text(r.loanNumber) },
      { header: 'Amount', width: 16, kind: 'money', value: (r) => rupees(r.amount) },
      { header: 'Method', width: 16, kind: 'text', value: (r) => methodText(r.method) },
      { header: 'Status', width: 18, kind: 'text', value: (r) => statusText(r.status) },
    ],
    totals: [
      totalRecords,
      { label: 'Total Amount', column: 4, kind: 'money', value: paiseTotal('totalAmount') },
    ],
  },
  collections: {
    sheetName: 'Collections Report',
    title: 'Collections Report',
    fileSlug: 'collections-report',
    columns: [
      { header: 'Loan', width: 16, kind: 'text', value: (r) => text(r.loanNumber) },
      { header: 'Candidate', width: 26, kind: 'text', value: (r) => text(r.candidateName) },
      { header: 'Recorded By', width: 22, kind: 'text', value: (r) => text(r.recordedBy) },
      { header: 'Amount', width: 16, kind: 'money', value: (r) => rupees(r.amount) },
      { header: 'Status', width: 18, kind: 'text', value: (r) => statusText(r.status) },
    ],
    totals: [
      totalRecords,
      { label: 'Total Amount', column: 4, kind: 'money', value: paiseTotal('totalAmount') },
    ],
  },
  ptps: {
    sheetName: 'PTP Report',
    title: 'PTP Report',
    fileSlug: 'ptp-report',
    columns: [
      { header: 'Loan', width: 16, kind: 'text', value: (r) => text(r.loanNumber) },
      { header: 'Candidate', width: 26, kind: 'text', value: (r) => text(r.candidateName) },
      { header: 'Promised', width: 16, kind: 'money', value: (r) => rupees(r.promisedAmount) },
      { header: 'Promise Date', width: 14, kind: 'date', value: (r) => dateCell(r.promiseDate) },
      { header: 'Status', width: 18, kind: 'text', value: (r) => statusText(r.status) },
    ],
    totals: [
      totalRecords,
      { label: 'Total Promised', column: 3, kind: 'money', value: paiseTotal('totalPromised') },
    ],
  },
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/** '2026-11-05' -> '05 Nov 2026' (parsed by parts — no timezone drift). */
function prettyDay(isoDay: string | null): string | null {
  if (!isoDay) return null
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDay)
  if (!m) return isoDay
  return `${m[3]} ${MONTHS[Number(m[2]) - 1]} ${m[1]}`
}

export interface ReportRange {
  /** Raw yyyy-mm-dd query values (or null when unbounded). */
  from: string | null
  to: string | null
}

export function buildReportWorkbook(
  def: ReportXlsxDefinition,
  data: any,
  range: ReportRange,
  now: Date = new Date(),
): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook()
  wb.creator = 'LoanOps'
  wb.created = now
  const ws = wb.addWorksheet(def.sheetName)
  const colCount = def.columns.length

  def.columns.forEach((c, i) => {
    ws.getColumn(i + 1).width = c.width
  })

  // Title + subtitle
  ws.mergeCells(1, 1, 1, colCount)
  const titleCell = ws.getCell(1, 1)
  titleCell.value = def.title
  titleCell.font = { name: 'Calibri', size: 14, bold: true, color: { argb: BRAND_GREEN } }
  const fromPretty = prettyDay(range.from)
  const toPretty = prettyDay(range.to)
  const rangeText =
    fromPretty && toPretty ? `${fromPretty} to ${toPretty}` : fromPretty ? `From ${fromPretty}` : toPretty ? `Up to ${toPretty}` : 'All time'
  const pad = (n: number) => String(n).padStart(2, '0')
  const generated = `${prettyDay(`${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`)} ${pad(now.getHours())}:${pad(now.getMinutes())}`
  ws.mergeCells(2, 1, 2, colCount)
  const subCell = ws.getCell(2, 1)
  subCell.value = `${rangeText} · Generated ${generated}`
  subCell.font = { name: 'Calibri', size: 10, color: { argb: GREY_TEXT } }

  // Header row (row 3), frozen with the title block
  const headerRow = ws.getRow(3)
  def.columns.forEach((c, i) => {
    const cell = headerRow.getCell(i + 1)
    cell.value = c.header
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: IVORY } }
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BRAND_GREEN } }
    cell.alignment = { vertical: 'middle' }
  })
  headerRow.height = 20
  ws.views = [{ state: 'frozen', ySplit: 3 }]

  // Data rows (typed cells)
  const items: any[] = Array.isArray(data?.items) ? data.items : []
  items.forEach((item, idx) => {
    const row = ws.getRow(4 + idx)
    def.columns.forEach((c, i) => {
      const cell = row.getCell(i + 1)
      const v = c.value(item)
      if (v == null) return
      cell.value = v as any
      if (c.kind === 'money') cell.numFmt = INR_NUMBER_FORMAT
      else if (c.kind === 'date') cell.numFmt = DATE_NUMBER_FORMAT
    })
  })

  // Totals block (bold), one blank row after the data
  let totalsRowIdx = 4 + items.length + 1
  for (const t of def.totals) {
    const v = t.value(data)
    if (v == null) continue
    const row = ws.getRow(totalsRowIdx)
    const labelCell = row.getCell(1)
    labelCell.value = t.label
    labelCell.font = { name: 'Calibri', size: 11, bold: true }
    const valueCell = row.getCell(t.column)
    valueCell.value = v
    valueCell.font = { name: 'Calibri', size: 11, bold: true }
    valueCell.numFmt = t.kind === 'money' ? INR_NUMBER_FORMAT : COUNT_NUMBER_FORMAT
    totalsRowIdx++
  }

  return wb
}

/**
 * Download filename: <report-slug>-<from>-to-<to>-<yyyymmdd-hhmm>.xlsx
 * (dates are yyyy-mm-dd; "all-time" when a bound is missing). Sanitised:
 * lowercase alphanumerics and dashes only, no spaces.
 */
export function reportXlsxFilename(def: ReportXlsxDefinition, range: ReportRange, now: Date = new Date()): string {
  const day = (d: string | null) => (d ? d.slice(0, 10) : 'all-time')
  const pad = (n: number) => String(n).padStart(2, '0')
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`
  const raw = `${def.fileSlug}-${day(range.from)}-to-${day(range.to)}-${stamp}.xlsx`
  return raw.toLowerCase().replace(/[^a-z0-9.-]+/g, '-')
}

export const XLSX_CONTENT_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
