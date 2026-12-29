// GET /api/owner/ledger — list ledger entries (paginated, filterable)
// With &format=xlsx the same org-scoped, type/search-filtered query is
// returned as a formatted Excel workbook instead of JSON.
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { requireOwner } from '@/lib/server/auth'
import { apiHandler, success, badRequest, validate, paginate, paginationSchema } from '@/lib/server/api'
import {
  buildLedgerWorkbook,
  ledgerXlsxFilename,
  XLSX_CONTENT_TYPE,
} from '@/lib/server/report-xlsx'

const LEDGER_TYPES = [
  'DISBURSEMENT',
  'PAYMENT_PRINCIPAL',
  'PAYMENT_INTEREST',
  'PAYMENT_FEES',
  'REFUND',
  'CORRECTION',
  'REVERSAL',
  'FEE',
] as const

const schema = paginationSchema.extend({
  type: z.enum(LEDGER_TYPES).optional(),
  search: z.string().trim().max(100).optional(),
  format: z.enum(['xlsx']).optional(),
})

const MAX_EXPORT_ROWS = 10_000

export const GET = apiHandler(async (req: NextRequest) => {
  const ctx = await requireOwner()
  const url = new URL(req.url)
  const params = Object.fromEntries(url.searchParams.entries())
  const { page, pageSize, type, search, format } = validate(schema, params)
  const { skip, take } = paginate(page, pageSize)

  const normalizedSearch = search?.trim()
  const searchType = normalizedSearch
    ? LEDGER_TYPES.find(
        (candidate) =>
          candidate === normalizedSearch.toUpperCase().replace(/[\s-]+/g, '_'),
      )
    : undefined
  const where = {
    organizationId: ctx.user.organizationId,
    ...(type ? { type: type as any } : {}),
    ...(normalizedSearch
      ? {
          OR: [
            { entryNumber: { contains: normalizedSearch, mode: 'insensitive' as const } },
            { debitAccount: { contains: normalizedSearch, mode: 'insensitive' as const } },
            { creditAccount: { contains: normalizedSearch, mode: 'insensitive' as const } },
            { description: { contains: normalizedSearch, mode: 'insensitive' as const } },
            { reference: { contains: normalizedSearch, mode: 'insensitive' as const } },
            ...(searchType ? [{ type: searchType as any }] : []),
          ],
        }
      : {}),
  }

  const serialize = (e: {
    id: string
    entryNumber: string
    type: string
    debitAccount: string
    creditAccount: string
    amount: number
    description: string | null
    reference: string | null
    createdAt: Date
  }) => ({
    id: e.id,
    entryNumber: e.entryNumber,
    type: e.type,
    debitAccount: e.debitAccount,
    creditAccount: e.creditAccount,
    amount: String(e.amount),
    description: e.description,
    reference: e.reference,
    createdAt: e.createdAt,
  })

  if (format === 'xlsx') {
    const total = await db.ledgerEntry.count({ where })
    if (total > MAX_EXPORT_ROWS) {
      return badRequest(
        `This export has ${total} entries; narrow the type or search filter to ${MAX_EXPORT_ROWS} or fewer.`,
      )
    }
    const [entries, aggregate] = await Promise.all([
      db.ledgerEntry.findMany({ where, orderBy: { createdAt: 'desc' } }),
      db.ledgerEntry.aggregate({ where, _sum: { amount: true } }),
    ])
    const wb = buildLedgerWorkbook({
      items: entries.map(serialize),
      total,
      totalAmount: String(aggregate._sum.amount ?? 0),
    })
    const buf = await wb.xlsx.writeBuffer()
    return new NextResponse(buf as BodyInit, {
      headers: {
        'Content-Type': XLSX_CONTENT_TYPE,
        'Content-Disposition': `attachment; filename="${ledgerXlsxFilename()}"`,
        'Cache-Control': 'no-store',
      },
    })
  }

  const [items, total, aggregate, disbursements, collections] = await Promise.all([
    db.ledgerEntry.findMany({
      where,
      skip,
      take,
      orderBy: { createdAt: 'desc' },
    }),
    db.ledgerEntry.count({ where }),
    db.ledgerEntry.aggregate({ where, _sum: { amount: true } }),
    db.ledgerEntry.count({ where: { ...where, type: 'DISBURSEMENT' as any } }),
    db.ledgerEntry.count({
      where: {
        ...where,
        type: { in: ['PAYMENT_PRINCIPAL', 'PAYMENT_INTEREST', 'PAYMENT_FEES'] as any },
      },
    }),
  ])

  return success({
    items: items.map(serialize),
    total,
    totalAmount: String(aggregate._sum.amount ?? 0),
    counts: { disbursements, collections },
    page,
    pageSize,
  })
})
