import assert from 'node:assert/strict'
import ExcelJS from 'exceljs'
import {
  REPORT_XLSX_DEFINITIONS,
  buildReportWorkbook,
  reportXlsxFilename,
  buildLedgerWorkbook,
  ledgerXlsxFilename,
  INR_NUMBER_FORMAT,
} from '../../src/lib/server/report-xlsx'

interface TestCase {
  name: string
  fn: () => void | Promise<void>
}

const tests: TestCase[] = []
function test(name: string, fn: () => void | Promise<void>) {
  tests.push({ name, fn })
}

const RANGE = { from: '2026-11-05', to: '2026-12-05' }
// 09:00 UTC = 14:30 IST — filenames/stamps are Asia/Kolkata wall time
const NOW = new Date('2026-12-05T09:00:00.000Z')

async function roundTrip(type: string, data: any): Promise<ExcelJS.Worksheet> {
  const def = REPORT_XLSX_DEFINITIONS[type]
  const wb = buildReportWorkbook(def, data, RANGE, NOW)
  const buf = await wb.xlsx.writeBuffer()
  const wb2 = new ExcelJS.Workbook()
  await wb2.xlsx.load(buf as any)
  const ws = wb2.worksheets[0]
  assert.ok(ws, 'workbook must contain a worksheet')
  return ws
}

const loansData = {
  type: 'loans',
  items: [
    {
      id: 'loan-1',
      loanNumber: 'LON-2024-0892',
      candidateName: 'Rahul Verma',
      principalAmount: '7500000',
      outstandingPrincipal: '6875000',
      status: 'ACTIVE',
      agent: 'Arjun Nair',
    },
    {
      id: 'loan-2',
      loanNumber: 'LON-2024-0900',
      candidateName: 'Priya Sharma',
      principalAmount: '10000000',
      outstandingPrincipal: '0',
      status: 'CLOSED',
      agent: null,
    },
  ],
  total: 2,
  totalDisbursed: '17500000',
  totalOutstanding: '6875000',
}

// ============================================================
// 1. Loans — structure, formatting, typed cells
// ============================================================

test('loans sheet: name, title, subtitle and on-screen headers', async () => {
  const ws = await roundTrip('loans', loansData)
  assert.equal(ws.name, 'Loans Report')
  assert.equal(ws.getCell(1, 1).value, 'Loans Report')
  assert.equal(ws.getCell(1, 1).font?.bold, true)
  assert.match(String(ws.getCell(2, 1).value), /05 Nov 2026 to 05 Dec 2026/)
  const headers = [1, 2, 3, 4, 5, 6].map((c) => ws.getCell(3, c).value)
  assert.deepEqual(headers, ['Loan #', 'Candidate', 'Agent', 'Principal', 'Outstanding', 'Status'])
})

test('loans sheet: header row is brand-filled, bold, and frozen with the title', async () => {
  const ws = await roundTrip('loans', loansData)
  const cell = ws.getCell(3, 1)
  assert.equal(cell.font?.bold, true)
  const fill: any = cell.fill
  assert.equal(fill?.fgColor?.argb, 'FF0A3D2C')
  const view: any = ws.views[0]
  assert.equal(view.state, 'frozen')
  assert.equal(view.ySplit, 3)
})

test('loans sheet: money cells are real numbers with the ₹ number format (summable)', async () => {
  const ws = await roundTrip('loans', loansData)
  const principal = ws.getCell(4, 4)
  assert.equal(typeof principal.value, 'number')
  assert.equal(principal.value, 75000)
  assert.equal(principal.numFmt, INR_NUMBER_FORMAT)
  assert.equal(ws.getCell(4, 5).value, 68750)
  assert.equal(ws.getCell(5, 4).value, 100000)
  // A SUM over the column reconciles with the API total (₹1,75,000.00)
  const sum = [4, 5].reduce((s, r) => s + Number(ws.getCell(r, 4).value), 0)
  assert.equal(sum, 175000)
})

test('loans sheet: status shows badge text, missing agent shows —, no raw internals leak', async () => {
  const ws = await roundTrip('loans', loansData)
  assert.equal(ws.getCell(4, 6).value, 'Active')
  assert.equal(ws.getCell(5, 6).value, 'Closed')
  assert.equal(ws.getCell(5, 3).value, '—')
  const allText = JSON.stringify(ws.getSheetValues())
  assert.ok(!allText.includes('loan-1'), 'internal id must not appear')
  assert.ok(!allText.includes('7500000'), 'raw paise must not appear')
})

test('loans sheet: totals block is bold and matches the API totals', async () => {
  const ws = await roundTrip('loans', loansData)
  // rows 4-5 data, row 6 blank, totals from row 7
  assert.equal(ws.getCell(7, 1).value, 'Total Records')
  assert.equal(ws.getCell(7, 2).value, 2)
  assert.equal(ws.getCell(8, 1).value, 'Total Disbursed')
  assert.equal(ws.getCell(8, 4).value, 175000)
  assert.equal(ws.getCell(8, 4).numFmt, INR_NUMBER_FORMAT)
  assert.equal(ws.getCell(8, 4).font?.bold, true)
  assert.equal(ws.getCell(9, 1).value, 'Total Outstanding')
  assert.equal(ws.getCell(9, 5).value, 68750)
})

test('loans sheet: column widths are set per column (not Excel defaults)', async () => {
  const ws = await roundTrip('loans', loansData)
  assert.equal(ws.getColumn(2).width, 26)
  assert.equal(ws.getColumn(4).width, 16)
})

// ============================================================
// 2. Other reports
// ============================================================

test('payments sheet mirrors the payments report with typed amount', async () => {
  const ws = await roundTrip('payments', {
    items: [
      {
        id: 'p1',
        paymentNumber: 'PAY-001',
        candidateName: 'Rahul Verma',
        loanNumber: 'LON-2024-0892',
        amount: '743750',
        method: 'BANK_TRANSFER',
        status: 'ALLOCATED',
      },
    ],
    total: 1,
    totalAmount: '743750',
  })
  assert.equal(ws.name, 'Payments Report')
  assert.equal(ws.getCell(4, 4).value, 7437.5)
  assert.equal(ws.getCell(4, 5).value, 'Bank Transfer')
  assert.equal(ws.getCell(4, 6).value, 'Allocated')
  assert.equal(ws.getCell(7, 4).value, 7437.5) // Total Amount under the Amount column
})

test('applications sheet mirrors the applications report', async () => {
  const ws = await roundTrip('applications', {
    items: [
      {
        id: 'a1',
        applicationNumber: 'APP-001',
        candidateName: 'Priya Sharma',
        principalAmount: '25000000',
        purpose: 'Home renovation',
        status: 'UNDER_REVIEW',
      },
    ],
    total: 1,
    totalPrincipal: '25000000',
  })
  assert.equal(ws.name, 'Applications Report')
  assert.equal(ws.getCell(4, 3).value, 250000)
  assert.equal(ws.getCell(4, 5).value, 'Under Review')
  assert.equal(ws.getCell(7, 3).value, 250000)
})

test('collections sheet mirrors the collections report', async () => {
  const ws = await roundTrip('collections', {
    items: [
      {
        id: 'c1',
        loanNumber: 'LON-2024-0892',
        candidateName: 'Rahul Verma',
        recordedBy: 'Arjun Nair',
        amount: '500000',
        status: 'VERIFIED',
      },
    ],
    total: 1,
    totalAmount: '500000',
  })
  assert.equal(ws.name, 'Collections Report')
  assert.equal(ws.getCell(4, 4).value, 5000)
  assert.equal(ws.getCell(4, 3).value, 'Arjun Nair')
})

test('ptp sheet: promise date is a real Date cell with dd-mmm-yyyy applied', async () => {
  const ws = await roundTrip('ptps', {
    items: [
      {
        id: 't1',
        loanNumber: 'LON-2024-0892',
        candidateName: 'Rahul Verma',
        promisedAmount: '743750',
        promiseDate: new Date('2026-12-10T00:00:00.000Z'),
        status: 'ACTIVE',
      },
    ],
    total: 1,
    totalPromised: '743750',
  })
  assert.equal(ws.name, 'PTP Report')
  const dateCell = ws.getCell(4, 4)
  assert.ok(dateCell.value instanceof Date, 'promise date must be a Date cell')
  assert.equal(dateCell.numFmt, 'dd-mmm-yyyy')
  assert.equal(ws.getCell(4, 3).value, 7437.5)
  assert.equal(ws.getCell(7, 3).value, 7437.5)
})

// ============================================================
// 3. Empty report + filename + coverage
// ============================================================

test('empty report still produces a workbook with title, headers and zero totals', async () => {
  const ws = await roundTrip('loans', { items: [], total: 0, totalDisbursed: '0', totalOutstanding: '0' })
  assert.equal(ws.getCell(3, 1).value, 'Loan #')
  assert.equal(ws.getCell(5, 1).value, 'Total Records')
  assert.equal(ws.getCell(5, 2).value, 0)
})

test('filename carries report slug, applied date range and a sanitised timestamp', () => {
  const name = reportXlsxFilename(REPORT_XLSX_DEFINITIONS.loans, RANGE, NOW)
  assert.equal(name, 'loans-report-2026-11-05-to-2026-12-05-20261205-1430.xlsx')
  assert.ok(!/\s/.test(name))
  const allTime = reportXlsxFilename(REPORT_XLSX_DEFINITIONS.ptps, { from: null, to: null }, NOW)
  assert.equal(allTime, 'ptps-report-all-time-to-all-time-20261205-1430.xlsx')
  // One-sided ranges keep the honest bound label
  assert.equal(
    reportXlsxFilename(REPORT_XLSX_DEFINITIONS.loans, { from: '2026-11-05', to: null }, NOW),
    'loans-report-2026-11-05-to-all-time-20261205-1430.xlsx',
  )
  // 20:00 UTC is 01:30 IST next day — filename date rolls to IST
  assert.equal(
    ledgerXlsxFilename(new Date('2026-12-05T20:00:00.000Z')),
    'ledger-20261206-0130.xlsx',
  )
})

test('every UI report type has an xlsx definition with an Excel-safe sheet name', () => {
  for (const key of ['loans', 'applications', 'payments', 'collections', 'ptps']) {
    const def = REPORT_XLSX_DEFINITIONS[key]
    assert.ok(def, `missing definition for ${key}`)
    assert.ok(def.sheetName.length <= 31)
    assert.ok(!/[\\/?*[\]:]/.test(def.sheetName), 'sheet name must not contain Excel-invalid chars')
  }
})


// ============================================================
// 4. Ledger workbook (replaced the legacy CSV download)
// ============================================================

const ledgerData = {
  items: [
    {
      id: 'led-1',
      entryNumber: 'LED-001',
      type: 'DISBURSEMENT',
      debitAccount: 'Loans Receivable',
      creditAccount: 'Cash',
      amount: '7500000',
      description: 'Loan disbursed',
      reference: 'LON-2024-0892',
      createdAt: new Date('2026-11-05T00:00:00.000Z'),
    },
    {
      id: 'led-2',
      entryNumber: 'LED-002',
      type: 'PAYMENT_PRINCIPAL',
      debitAccount: 'Cash',
      creditAccount: 'Loans Receivable',
      amount: '625000',
      description: '=SUM(A1:A2) must stay text',
      reference: 'PAY-001',
      createdAt: new Date('2026-12-05T00:00:00.000Z'),
    },
  ],
  total: 2,
  totalAmount: '8125000',
}

async function ledgerRoundTrip(data: any): Promise<ExcelJS.Worksheet> {
  const wb = buildLedgerWorkbook(data, NOW)
  const buf = await wb.xlsx.writeBuffer()
  const wb2 = new ExcelJS.Workbook()
  await wb2.xlsx.load(buf as any)
  const ws = wb2.worksheets[0]
  assert.ok(ws, 'ledger workbook must contain a worksheet')
  return ws
}

test('ledger sheet: name, title, subtitle, headers, brand fill and freeze', async () => {
  const ws = await ledgerRoundTrip(ledgerData)
  assert.equal(ws.name, 'Ledger')
  assert.equal(ws.getCell(1, 1).value, 'Ledger')
  assert.match(String(ws.getCell(2, 1).value), /2 entries/)
  const headers = [1, 2, 3, 4, 5, 6, 7, 8].map((c) => ws.getCell(3, c).value)
  assert.deepEqual(headers, [
    'Entry Number', 'Type', 'Debit Account', 'Credit Account',
    'Amount', 'Description', 'Reference', 'Date',
  ])
  const fill: any = ws.getCell(3, 1).fill
  assert.equal(fill?.fgColor?.argb, 'FF0A3D2C')
  const view: any = ws.views[0]
  assert.equal(view.state, 'frozen')
  assert.equal(view.ySplit, 3)
  assert.equal(ws.getColumn(6).width, 42)
})

test('ledger sheet: typed money/date cells, title-case type, formula text neutralised', async () => {
  const ws = await ledgerRoundTrip(ledgerData)
  assert.equal(ws.getCell(4, 5).value, 75000)
  assert.equal(ws.getCell(4, 5).numFmt, INR_NUMBER_FORMAT)
  assert.equal(ws.getCell(5, 2).value, 'Payment Principal')
  assert.equal(ws.getCell(5, 6).value, "'=SUM(A1:A2) must stay text")
  const dateCell = ws.getCell(4, 8)
  assert.ok(dateCell.value instanceof Date, 'ledger date must be a Date cell')
  assert.equal(dateCell.numFmt, 'dd-mmm-yyyy')
  const sum = [4, 5].reduce((acc, r) => acc + Number(ws.getCell(r, 5).value), 0)
  assert.equal(sum, 81250)
})

test('ledger sheet: bold totals reconcile; empty ledger keeps shape; filename', async () => {
  const ws = await ledgerRoundTrip(ledgerData)
  assert.equal(ws.getCell(7, 1).value, 'Total Records')
  assert.equal(ws.getCell(7, 2).value, 2)
  assert.equal(ws.getCell(8, 1).value, 'Total Amount')
  assert.equal(ws.getCell(8, 5).value, 81250)
  assert.equal(ws.getCell(8, 5).font?.bold, true)
  const empty = await ledgerRoundTrip({ items: [], total: 0, totalAmount: '0' })
  assert.equal(empty.getCell(3, 1).value, 'Entry Number')
  assert.equal(empty.getCell(5, 1).value, 'Total Records')
  assert.equal(empty.getCell(5, 2).value, 0)
  assert.equal(empty.getCell(6, 5).value, 0)
  assert.equal(ledgerXlsxFilename(NOW), 'ledger-20261205-1430.xlsx')
})

// ============================================================
// RUNNER
// ============================================================

async function runTests() {
  console.log(`\nRunning ${tests.length} report-xlsx unit tests...\n`)
  let passed = 0
  for (const t of tests) {
    try {
      await t.fn()
      console.log(`✓ ${t.name}`)
      passed++
    } catch (err) {
      console.error(`✗ ${t.name}`)
      console.error(err)
      process.exit(1)
    }
  }
  console.log(`\nAll ${passed}/${tests.length} report-xlsx unit tests passed.`)
}
runTests()
