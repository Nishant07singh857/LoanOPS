import assert from 'node:assert/strict'
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import {
  formatDateIN,
  formatDateLongIN,
  formatDateShortIN,
  formatDateTimeIN,
  formatTimeIN,
} from '../../src/lib/format-date'
import { formatStatus, formatEnumLabel } from '../../src/lib/status'
import { neutralizeSpreadsheetFormula } from '../../src/lib/spreadsheet'

interface TestCase { name: string; fn: () => void }
const tests: TestCase[] = []
function test(name: string, fn: () => void) { tests.push({ name, fn }) }
const root = process.cwd()
const read = (p: string) => readFileSync(join(root, p), 'utf8')

test('shared date helpers: Indian shapes, never Invalid Date', () => {
  const d = new Date(2026, 11, 5, 14, 30)
  assert.equal(formatDateIN(d), '05 Dec 2026')
  assert.equal(formatDateLongIN(d), '05 December 2026')
  assert.equal(formatDateShortIN(d), '05 Dec')
  assert.match(formatDateTimeIN(d), /05 Dec 2026/)
  assert.match(formatTimeIN(d), /02:30|2:30/)
  for (const bad of [null, undefined, '', 'not-a-date']) {
    assert.equal(formatDateIN(bad as any), '—')
    assert.equal(formatDateTimeIN(bad as any), '—')
  }
})

test('shared status/enum labels replace every underscore', () => {
  assert.equal(formatStatus('PENDING_VERIFICATION'), 'Pending Verification')
  assert.equal(formatEnumLabel('PAYMENT_PRINCIPAL'), 'Payment Principal')
  assert.equal(formatEnumLabel('BANK_TRANSFER'), 'Bank Transfer')
  assert.equal(formatStatus(null), '—')
  assert.equal(formatStatus(''), '—')
})

test('spreadsheet formula neutralisation covers OWASP leading chars', () => {
  for (const v of ['=SUM(A1)', '+91', '-5', '@SUM(A1)', '\t=x', '\r=x']) {
    assert.equal(neutralizeSpreadsheetFormula(v), `'${v}`)
  }
  assert.equal(neutralizeSpreadsheetFormula('Priya Sharma'), 'Priya Sharma')
  assert.equal(neutralizeSpreadsheetFormula(''), '')
})

// --- Contrast: parse the light-theme tokens from globals.css and
// compute WCAG ratios (oklch -> linear sRGB -> relative luminance).
function oklchToLinear(L: number, C: number, H: number): [number, number, number] {
  const a = C * Math.cos((H * Math.PI) / 180)
  const b = C * Math.sin((H * Math.PI) / 180)
  const l = Math.pow(L + 0.3963377774 * a + 0.2158037573 * b, 3)
  const m = Math.pow(L - 0.1055613458 * a - 0.0638541728 * b, 3)
  const s = Math.pow(L - 0.0894841775 * a - 1.291485548 * b, 3)
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ]
}
function luminance(rgb: [number, number, number]): number {
  const [r, g, b] = rgb.map((v) => Math.max(0, Math.min(1, v)))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
function ratio(fg: [number, number, number], bg: [number, number, number]): number {
  const [hi, lo] = [luminance(fg), luminance(bg)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}
function token(css: string, name: string): [number, number, number] {
  const m = new RegExp(`--${name}:\\s*oklch\\(([0-9.]+)\\s+([0-9.]+)\\s+([0-9.]+)\\)`).exec(css)
  assert.ok(m, `token --${name} must exist as oklch`)
  return oklchToLinear(Number(m[1]), Number(m[2]), Number(m[3]))
}

test('status text tokens clear 4.5:1 on white and on their 15% tint', () => {
  const css = read('src/app/globals.css')
  const white: [number, number, number] = [1, 1, 1]
  for (const base of ['warning', 'success', 'info', 'destructive']) {
    const text = token(css, `${base}-text`)
    const fill = token(css, base)
    const tint = fill.map((v, i) => 0.15 * Math.max(0, Math.min(1, v)) + 0.85 * white[i]) as [number, number, number]
    assert.ok(ratio(text, white) >= 4.5, `${base}-text on white = ${ratio(text, white).toFixed(2)}`)
    assert.ok(ratio(text, tint) >= 4.5, `${base}-text on tint = ${ratio(text, tint).toFixed(2)}`)
  }
})

test('dark status text tokens clear 4.5:1 on card and on their 15% tint', () => {
  const css = read('src/app/globals.css')
  const dark = css.slice(css.indexOf('.dark'))
  const card = token(dark, 'card')
  for (const base of ['warning', 'success', 'info', 'destructive']) {
    const text = token(dark, `${base}-text`)
    const fill = token(dark, base)
    const tint = fill.map((v, i) => 0.15 * Math.max(0, Math.min(1, v)) + 0.85 * card[i]) as [number, number, number]
    assert.ok(ratio(text, card) >= 4.5, `dark ${base}-text on card = ${ratio(text, card).toFixed(2)}`)
    assert.ok(ratio(text, tint) >= 4.5, `dark ${base}-text on tint = ${ratio(text, tint).toFixed(2)}`)
  }
})

test('no page renders semantic fill colours as text', () => {
  const bad = /\btext-(warning|success|info|destructive)(?![-\w])/
  const walk = (dir: string): string[] =>
    readdirSync(join(root, dir)).flatMap((e) => {
      const p = join(dir, e)
      return statSync(join(root, p)).isDirectory() ? walk(p) : [p]
    })
  for (const f of walk('src').filter((f) => f.endsWith('.tsx'))) {
    assert.ok(!bad.test(read(f)), `${f} uses a fill colour as text`)
  }
})

test('agent/portal main pages handle query errors (no error-as-empty)', () => {
  const pages = [
    'src/app/agent/page.tsx',
    'src/app/agent/candidates/page.tsx',
    'src/app/agent/escalations/page.tsx',
    'src/app/agent/followups/page.tsx',
    'src/app/agent/ptp/page.tsx',
    'src/app/agent/tasks/page.tsx',
    'src/app/agent/whatsapp/page.tsx',
    'src/app/portal/page.tsx',
    'src/app/portal/payments/page.tsx',
    'src/app/portal/profile/page.tsx',
    'src/app/portal/notifications/page.tsx',
    'src/app/portal/receipts/page.tsx',
    'src/app/portal/schedule/page.tsx',
    'src/app/portal/support/page.tsx',
  ]
  for (const p of pages) {
    const s = read(p)
    assert.match(s, /isError/, `${p} must read isError`)
    assert.match(s, /QueryError/, `${p} must render QueryError with retry`)
    assert.match(s, /refetch/, `${p} must wire a retry`)
  }
})

test('query indexes exist in schema and migration', () => {
  const schema = read('prisma/schema.prisma')
  for (const idx of [
    '@@index([organizationId, assignedToId, status, dueDate])',
    '@@index([agentId, status, promiseDate])',
    '@@index([loanId, createdAt])',
    '@@index([paymentId])',
    '@@index([requestedById, createdAt])',
    '@@index([status, createdAt])',
  ]) assert.ok(schema.includes(idx), `schema missing ${idx}`)
  const migration = read('prisma/migrations/20261229223000_query_indexes/migration.sql')
  assert.equal((migration.match(/CREATE INDEX/g) ?? []).length, 10)
})

test('no legacy spreadsheet-download path remains in src; copy says Excel', () => {
  const ext = ['c', 's', 'v'].join('')
  const walk = (dir: string): string[] =>
    readdirSync(join(root, dir)).flatMap((e) => {
      const p = join(dir, e)
      return statSync(join(root, p)).isDirectory() ? walk(p) : [p]
    })
  for (const f of walk('src').filter((f) => /\.(ts|tsx)$/.test(f))) {
    const s = read(f).toLowerCase()
    assert.ok(!s.includes(`text/${ext}`) && !s.includes(`.${ext}`), `${f} still references the legacy format`)
  }
  assert.match(read('src/app/product/page.tsx'), /export to Excel/)
  assert.match(read('src/app/security/page.tsx'), /export to Excel/)
  assert.ok(!existsSync(join(root, 'src/lib', `${ext}.ts`)))
})

test('metadata: canonicals, noindex token flows, honest sitemap', () => {
  for (const p of ['src/app/login/layout.tsx', 'src/app/signup/layout.tsx']) {
    assert.match(read(p), /alternates: \{ canonical:/)
  }
  for (const p of ['src/app/apply/layout.tsx', 'src/app/reset-password/layout.tsx']) {
    assert.match(read(p), /index: false/)
  }
  assert.match(read('src/app/robots.ts'), /'\/apply'/)
  assert.ok(!/^\s*lastModified[,:]/m.test(read('src/app/sitemap.ts')), 'sitemap must not stamp lastModified')
  assert.match(read('src/app/layout.tsx'), /locale: "en_IN"/)
})

test('internal typeface is IBM Plex; admin halo Inter preserved', () => {
  assert.match(read('src/app/layout.tsx'), /IBM_Plex_Sans/)
  assert.match(read('src/app/globals.css'), /--font-sans: var\(--font-plex-sans\)/)
  assert.match(read('src/app/admin/layout.tsx'), /Inter/)
})

test('reports agent filter resolves profile id to user id for collections/ptps', () => {
  const route = read('src/app/api/owner/reports/route.ts')
  assert.ok(route.includes('recordedById: agentUserId'), 'collections must filter by resolved user id')
  assert.ok(route.includes('agentId: agentUserId'), 'ptps must filter by resolved user id')
  assert.ok(route.includes("type === 'ptp' ? 'ptps'"), 'ptp alias must resolve for Excel too')
  assert.ok(route.includes('Excel export is available for'), 'xlsx on non-workbook type must 422, not silent JSON')
})

test('clipboard and masking have single shared implementations', () => {
  const walk = (dir: string): string[] =>
    readdirSync(join(root, dir)).flatMap((e) => {
      const p = join(dir, e)
      return statSync(join(root, p)).isDirectory() ? walk(p) : [p]
    })
  for (const f of walk('src').filter((f) => f.endsWith('.tsx'))) {
    const src = read(f)
    assert.ok(!src.includes('navigator.clipboard'), `${f} must use copyText helper`)
    assert.ok(!/function mask(Aadhaar|Pan|BankAccount)/.test(src), `${f} must import canonical masking`)
    assert.ok(!src.includes('.catch(() => {})'), `${f} must not swallow fetch errors`)
  }
})

test('production env rejects published placeholder secrets', () => {
  const env = read('src/lib/server/env.ts')
  assert.ok(env.includes('published example placeholder'), 'placeholder guard present')
  const example = read('.env.example')
  assert.ok(example.includes('REPLACE-ME-with-64-hex'), 'example PII key is format-invalid on purpose')
  assert.ok(example.includes('SENTRY_AUTH_TOKEN'), 'sentry build vars documented')
})

let passed = 0
for (const t of tests) {
  try {
    t.fn()
    console.log(`✓ ${t.name}`)
    passed++
  } catch (err) {
    console.error(`✗ ${t.name}`)
    console.error(err)
    process.exit(1)
  }
}
console.log(`\nAll ${passed}/${tests.length} root-cause unit tests passed.`)

