import assert from 'node:assert/strict'
import {
  REPORT_CSV_DEFINITIONS,
  buildReportCsv,
  reportCsvFilename,
} from '../../src/lib/report-csv'

interface TestCase {
  name: string
  fn: () => void | Promise<void>
}

const tests: TestCase[] = []
function test(name: string, fn: () => void | Promise<void>) {
  tests.push({ name, fn })
}

/** Split a built CSV into lines (after the BOM) and cells, honouring quoted commas. */
function parse(csv: string): string[][] {
  assert.equal(csv.charCodeAt(0), 0xfeff, 'CSV must start with a UTF-8 BOM')
  return csv
    .slice(1)
    .trimEnd()
    .split('\r\n')
    .map((line) => {
      if (line === '') return []
      const cells: string[] = []
      const re = /"((?:[^"]|"")*)"/g
      let m: RegExpExecArray | null
      while ((m = re.exec(line)) !== null) cells.push(m[1].replace(/""/g, '"'))
      return cells
    })
}

// ============================================================
// 1. Loans — headers are the on-screen labels, money is ₹-formatted
// ============================================================

const loansData = {
  type: 'loans',
  items: [
    {
      id: 'loan-1',
      loanNumber: 'LON-2024-0892',
      candidateName: 'Rahul Verma',
      principalAmount: '7500000',
      outstandingPrincipal: '6875000',
      totalCollected: '743750',
      status: 'ACTIVE',
      agent: 'Arjun Nair',
    },
    {
      id: 'loan-2',
      loanNumber: 'LON-2024-0900',
      candidateName: 'Priya Sharma',
      principalAmount: '10000000',
      outstandingPrincipal: '0',
      totalCollected: '10000000',
      status: 'CLOSED',
      agent: null,
    },
  ],
  total: 2,
  totalDisbursed: '17500000',
  totalOutstanding: '6875000',
}

test('loans CSV headers are the on-screen labels, not raw API keys', () => {
  const rows = parse(buildReportCsv(REPORT_CSV_DEFINITIONS.loans, loansData))
  assert.deepEqual(rows[0], ['Loan #', 'Candidate', 'Agent', 'Principal', 'Outstanding', 'Status'])
})

test('loans CSV money cells match the table formatting (₹, Indian grouping, 2 decimals)', () => {
  const rows = parse(buildReportCsv(REPORT_CSV_DEFINITIONS.loans, loansData))
  assert.equal(rows[1][3], '₹75,000.00')
  assert.equal(rows[1][4], '₹68,750.00')
  assert.equal(rows[2][3], '₹1,00,000.00')
  assert.equal(rows[2][4], '₹0.00')
})

test('loans CSV status uses the badge display text and missing agent renders as —', () => {
  const rows = parse(buildReportCsv(REPORT_CSV_DEFINITIONS.loans, loansData))
  assert.equal(rows[1][5], 'Active')
  assert.equal(rows[2][5], 'Closed')
  assert.equal(rows[2][2], '—')
})

test('loans CSV carries no hidden API-only columns (no id / mobile / raw paise)', () => {
  const csv = buildReportCsv(REPORT_CSV_DEFINITIONS.loans, loansData)
  assert.ok(!csv.includes('loan-1'), 'internal id must not leak into the file')
  assert.ok(!csv.includes('7500000'), 'raw paise must not appear')
  assert.ok(!csv.includes('principalAmount'), 'raw field names must not appear')
})

test('loans CSV totals block mirrors the preview footer totals', () => {
  const rows = parse(buildReportCsv(REPORT_CSV_DEFINITIONS.loans, loansData))
  assert.deepEqual(rows[3], [], 'a blank separator line precedes the totals')
  assert.deepEqual(rows[4], ['Total records', '2'])
  assert.deepEqual(rows[5], ['Total Disbursed', '₹1,75,000.00'])
  assert.deepEqual(rows[6], ['Total Outstanding', '₹68,750.00'])
})

// ============================================================
// 2. Payments / collections / applications / PTPs
// ============================================================

test('payments CSV mirrors the payments table (method spaces, ₹ amount, totals)', () => {
  const data = {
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
  }
  const rows = parse(buildReportCsv(REPORT_CSV_DEFINITIONS.payments, data))
  assert.deepEqual(rows[0], ['Payment #', 'Candidate', 'Loan', 'Amount', 'Method', 'Status'])
  assert.deepEqual(rows[1], ['PAY-001', 'Rahul Verma', 'LON-2024-0892', '₹7,437.50', 'BANK TRANSFER', 'Allocated'])
  assert.deepEqual(rows[3], ['Total records', '1'])
  assert.deepEqual(rows[4], ['Total Amount', '₹7,437.50'])
})

test('collections CSV mirrors the collections table', () => {
  const data = {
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
  }
  const rows = parse(buildReportCsv(REPORT_CSV_DEFINITIONS.collections, data))
  assert.deepEqual(rows[0], ['Loan', 'Candidate', 'Recorded By', 'Amount', 'Status'])
  assert.deepEqual(rows[1], ['LON-2024-0892', 'Rahul Verma', 'Arjun Nair', '₹5,000.00', 'Verified'])
})

test('applications CSV mirrors the applications table', () => {
  const data = {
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
  }
  const rows = parse(buildReportCsv(REPORT_CSV_DEFINITIONS.applications, data))
  assert.deepEqual(rows[0], ['App #', 'Candidate', 'Amount', 'Purpose', 'Status'])
  assert.deepEqual(rows[1], ['APP-001', 'Priya Sharma', '₹2,50,000.00', 'Home renovation', 'Under Review'])
  assert.deepEqual(rows[3], ['Total records', '1'])
  assert.deepEqual(rows[4], ['Total Principal', '₹2,50,000.00'])
})

test('ptp CSV mirrors the PTP table (promise date in the on-screen en-IN shape)', () => {
  const data = {
    items: [
      {
        id: 't1',
        loanNumber: 'LON-2024-0892',
        candidateName: 'Rahul Verma',
        promisedAmount: '743750',
        promiseDate: '2026-12-10T00:00:00.000Z',
        status: 'ACTIVE',
      },
    ],
    total: 1,
    totalPromised: '743750',
  }
  const rows = parse(buildReportCsv(REPORT_CSV_DEFINITIONS.ptps, data))
  assert.deepEqual(rows[0], ['Loan', 'Candidate', 'Promised', 'Promise Date', 'Status'])
  assert.equal(rows[1][2], '₹7,437.50')
  assert.match(rows[1][3], /^\d{2} Dec 2026$/)
  assert.equal(rows[1][4], 'Active')
})

// ============================================================
// 3. Escaping, empty state, filename
// ============================================================

test('cells with commas, quotes and formula-leading names are safely escaped', () => {
  const data = {
    items: [
      {
        id: 'a1',
        applicationNumber: 'APP-002',
        candidateName: '=SUM(A1:A9)',
        principalAmount: '100',
        purpose: 'He said "yes", twice',
        status: 'DRAFT',
      },
    ],
    total: 1,
    totalPrincipal: '100',
  }
  const csv = buildReportCsv(REPORT_CSV_DEFINITIONS.applications, data)
  const rows = parse(csv)
  // Formula-leading cell is neutralized with a leading apostrophe (OWASP).
  assert.equal(rows[1][1], "'=SUM(A1:A9)")
  assert.equal(rows[1][3], 'He said "yes", twice')
  assert.ok(csv.includes('\r\n'), 'CRLF line endings (RFC 4180)')
})

test('empty report still produces a headers + totals file body', () => {
  const rows = parse(buildReportCsv(REPORT_CSV_DEFINITIONS.loans, { items: [], total: 0 }))
  assert.deepEqual(rows[0], ['Loan #', 'Candidate', 'Agent', 'Principal', 'Outstanding', 'Status'])
  assert.deepEqual(rows[2], ['Total records', '0'])
})

test('filename carries report slug, applied date range and a sanitised timestamp', () => {
  const name = reportCsvFilename(
    REPORT_CSV_DEFINITIONS.loans,
    new Date('2026-11-05T00:00:00.000Z'),
    new Date('2026-12-05T00:00:00.000Z'),
    new Date('2026-12-05T14:30:00'),
  )
  assert.equal(name, 'loans-report-2026-11-05-to-2026-12-05-20261205-1430.csv')
  assert.ok(!/\s/.test(name), 'no spaces in filename')
})

test('filename falls back to all-time when a bound is missing', () => {
  const name = reportCsvFilename(REPORT_CSV_DEFINITIONS.ptps, null, null, new Date('2026-12-05T09:05:00'))
  assert.equal(name, 'ptp-report-all-time-to-all-time-20261205-0905.csv')
})

test('every UI report type has a CSV definition', () => {
  for (const key of ['loans', 'applications', 'payments', 'collections', 'ptps']) {
    assert.ok(REPORT_CSV_DEFINITIONS[key], `missing definition for ${key}`)
  }
})

// ============================================================
// RUNNER
// ============================================================

async function runTests() {
  console.log(`\nRunning ${tests.length} report-csv unit tests...\n`)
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
  console.log(`\nAll ${passed}/${tests.length} report-csv unit tests passed.`)
}
runTests()
