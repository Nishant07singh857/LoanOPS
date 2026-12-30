// GET /api/owner/reports?type=&from=&to=&agent=&status= — report data
// With &format=xlsx the five on-screen reports (loans, applications,
// payments, collections, ptps) return the same payload as a properly
// formatted Excel workbook instead of JSON — same query, same filters.
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireOwner } from '@/lib/server/auth'
import { apiHandler, success, badRequest, unprocessable } from '@/lib/server/api'
import {
  REPORT_XLSX_DEFINITIONS,
  buildReportWorkbook,
  reportXlsxFilename,
  XLSX_CONTENT_TYPE,
} from '@/lib/server/report-xlsx'

export const GET = apiHandler(async (req: NextRequest) => {
  const ctx = await requireOwner()
  const orgId = ctx.user.organizationId
  const url = new URL(req.url)
  const type = url.searchParams.get('type') || 'loans'
  const from = url.searchParams.get('from') ? new Date(url.searchParams.get('from')!) : null
  const to = url.searchParams.get('to') ? new Date(url.searchParams.get('to')!) : null
  // An unparseable date must be a 422, not a 500: an Invalid Date
  // object otherwise flows into Prisma's date filters and throws
  // there (red-team round 3, P3 — `from=garbage`).
  if ((from && Number.isNaN(from.getTime())) || (to && Number.isNaN(to.getTime()))) {
    return unprocessable('Invalid date filter: from/to must be valid dates')
  }
  const agent = url.searchParams.get('agent') || null
  const status = url.searchParams.get('status') || null

  // Per-type allowlist for the `status` filter. Each branch below feeds
  // `status` into a different model's enum column, so an out-of-enum value
  // must be rejected here (422) instead of reaching Prisma and 500ing.
  // The mapping follows the branches as written:
  // - loans / portfolio -> the DERIVED loan status the rows display
  //   (deriveLoanStatus below): the stored LoanStatus values plus
  //   'OVERDUE', which derivation produces for an ACTIVE loan whose next
  //   unpaid installment is past due. Filtering matches what the user
  //   sees — never the raw stored column.
  // - overdue / disbursement -> Loan.status (LoanStatus).
  //   Note: the disbursement and overdue branches apply `status` to the
  //   related loan, not to Disbursement.status / Installment.status.
  // - payments / collections -> Payment.status (PaymentStatus)
  // - applications -> Application.status (ApplicationStatus)
  // - ptps / ptp (alias) -> Ptp.status (PtpStatus)
  // - audit -> AuditLog.action (AuditAction)
  // Types that never read `status` (agent_performance, reconciliation) have
  // no entry, so their behaviour is unchanged.
  const STATUS_ALLOWLIST: Record<string, readonly string[]> = {
    loans: ['PENDING_DISBURSEMENT', 'ACTIVE', 'CLOSED', 'DEFAULTED', 'WRITTEN_OFF', 'OVERDUE'],
    portfolio: ['PENDING_DISBURSEMENT', 'ACTIVE', 'CLOSED', 'DEFAULTED', 'WRITTEN_OFF', 'OVERDUE'],
    overdue: ['PENDING_DISBURSEMENT', 'ACTIVE', 'CLOSED', 'DEFAULTED', 'WRITTEN_OFF'],
    disbursement: ['PENDING_DISBURSEMENT', 'ACTIVE', 'CLOSED', 'DEFAULTED', 'WRITTEN_OFF'],
    payments: ['INITIATED', 'PENDING_VERIFICATION', 'VERIFIED', 'ALLOCATED', 'FAILED', 'REJECTED'],
    collections: ['INITIATED', 'PENDING_VERIFICATION', 'VERIFIED', 'ALLOCATED', 'FAILED', 'REJECTED'],
    applications: ['DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'REJECTED', 'INFORMATION_REQUESTED'],
    ptps: ['ACTIVE', 'FULFILLED', 'BROKEN', 'CANCELLED'],
    ptp: ['ACTIVE', 'FULFILLED', 'BROKEN', 'CANCELLED'],
    audit: ['CREATE', 'UPDATE', 'DELETE', 'APPROVE', 'REJECT', 'SUBMIT', 'VERIFY', 'ALLOCATE', 'DISBURSE', 'REFUND', 'RESTRUCTURE', 'CORRECT', 'REVOKE', 'LOGIN', 'LOGOUT', 'LOGIN_FAILED', 'PASSWORD_RESET', 'REVEAL_PII', 'ROLE_CHANGE', 'SETTINGS_CHANGE', 'CONSENT_GIVEN', 'DATA_REQUEST', 'FILE_UPLOAD', 'FILE_ACCESS', 'PTP_CREATE', 'PTP_UPDATE', 'ESCALATE', 'AGREE'],
  }
  const allowedStatuses = STATUS_ALLOWLIST[type]
  if (status && allowedStatuses && !allowedStatuses.includes(status)) {
    return unprocessable('Invalid status filter for this report type')
  }

  // Excel exists only for the five on-screen reports. Guard here,
  // before the branches: portfolio/audit/etc. return JSON directly
  // and would otherwise silently ignore format=xlsx with a 200.
  if (
    url.searchParams.get('format') === 'xlsx' &&
    !REPORT_XLSX_DEFINITIONS[type === 'ptp' ? 'ptps' : type]
  ) {
    return unprocessable('Excel export is available for loans, applications, payments, collections and ptps reports')
  }

  // Excel download for the five on-screen reports: the branches below
  // hand their finished payload to respondReport, which renders it as
  // JSON (default) or as an .xlsx workbook (format=xlsx) built from the
  // very same payload — no second query, no divergent numbers.
  const rangeRaw = { from: url.searchParams.get('from'), to: url.searchParams.get('to') }
  // The agent filter carries an AgentProfile id (what the UI sends).
  // Candidate assignment keys off the profile id, but Ptp.agentId,
  // Payment.recordedById and AuditLog.userId are User ids — resolve
  // once so collections/ptps/audit filter the same human the other
  // reports do (previously they silently matched nobody).
  const agentUserId = agent
    ? (await db.agentProfile.findFirst({
        where: { id: agent, organizationId: orgId },
        select: { userId: true },
      }))?.userId ?? agent
    : null

  const respondReport = async (payload: any): Promise<NextResponse> => {
    // 'ptp' is an accepted alias of 'ptps' for JSON; the workbook
    // definition is keyed 'ptps', so normalise before lookup or the
    // alias silently returns JSON for format=xlsx.
    const def = REPORT_XLSX_DEFINITIONS[type === 'ptp' ? 'ptps' : type]
    if (url.searchParams.get('format') === 'xlsx' && !def) {
      return unprocessable('Excel export is available for loans, applications, payments, collections and ptps reports')
    }
    if (url.searchParams.get('format') !== 'xlsx' || !def) return success(payload)
    const wb = buildReportWorkbook(def, payload, rangeRaw)
    const buf = await wb.xlsx.writeBuffer()
    return new NextResponse(buf as BodyInit, {
      headers: {
        'Content-Type': XLSX_CONTENT_TYPE,
        'Content-Disposition': `attachment; filename="${reportXlsxFilename(def, rangeRaw)}"`,
      },
    })
  }

  // Compute common date filter
  const dateFilter = (field: string) => {
    const f: any = {}
    if (from) f.gte = from
    if (to) f.lt = new Date(to.getTime() + 24 * 60 * 60 * 1000) // inclusive of 'to' day
    return Object.keys(f).length ? { [field]: f } : {}
  }

  // Business-date filter (live-audit finding D.3): reports previously
  // filtered every type on createdAt — the row's ingestion time — so a
  // "Last 30 days" range still returned years-old business records whose
  // createdAt happened to be recent (seeded/migrated data), and ignored
  // records whose business date was in range. Each report now filters on
  // the date the report is about (loan disbursedAt, application
  // submittedAt, PTP promiseDate), falling back to createdAt only when the
  // business date is null (e.g. an undisburied loan, a draft application).
  const businessDateFilter = (primary: string, fallback: string) => {
    if (!from && !to) return {}
    const range: any = {}
    if (from) range.gte = from
    if (to) range.lt = new Date(to.getTime() + 24 * 60 * 60 * 1000)
    return {
      OR: [
        { [primary]: range },
        { [primary]: null, [fallback]: range },
      ],
    }
  }

  // Canonical derived loan status — the same derivation the Loans list API
  // uses (src/app/api/owner/loans/route.ts): an ACTIVE loan whose next
  // unpaid installment is past due IS "OVERDUE", whatever the stored
  // status column still says.
  const deriveLoanStatus = (l: {
    status: string
    schedule?: Array<{ dueDate: Date; status: string }>
  }): string => {
    if (l.status !== 'ACTIVE') return l.status
    const next = l.schedule?.[0]
    if (next && (next.status === 'OVERDUE' || (new Date(next.dueDate) < new Date() && next.status !== 'PAID'))) {
      return 'OVERDUE'
    }
    return l.status
  }
  const nextUnpaidSchedule = {
    where: { status: { not: 'PAID' as const } },
    orderBy: { dueDate: 'asc' as const },
    take: 1,
    select: { dueDate: true, status: true },
  }

  // The loans / portfolio branches filter on the same derived status
  // they display. Derivation only ever remaps ACTIVE loans (to
  // OVERDUE), so the DB pre-filter for a requested derived status is:
  // OVERDUE -> stored ACTIVE; any other value -> itself. The exact
  // match then happens in memory against deriveLoanStatus, which keeps
  // totals and counts consistent with the rows actually returned.
  const storedStatusForDerived = (s: string) => (s === 'OVERDUE' ? 'ACTIVE' : s)
  const matchesDerivedStatus = (l: {
    status: string
    schedule?: Array<{ dueDate: Date; status: string }>
  }) => !status || deriveLoanStatus(l) === status

  if (type === 'loans') {
    const fetched = await db.loan.findMany({
      where: {
        organizationId: orgId,
        ...(status ? { status: storedStatusForDerived(status) as any } : {}),
        ...businessDateFilter('disbursedAt', 'createdAt'),
        ...(agent ? { candidate: { assignedAgentId: agent } } : {}),
      },
      orderBy: { createdAt: 'desc' },
      include: {
        candidate: {
          include: { assignedAgent: { include: { user: { select: { name: true } } } } },
        },
        schedule: nextUnpaidSchedule,
        _count: { select: { payments: true } },
      },
    })
    const loans = fetched.filter(matchesDerivedStatus)
    return respondReport({
      type,
      items: loans.map((l) => ({
        id: l.id,
        loanNumber: l.loanNumber,
        candidateName: l.candidate.fullName,
        principalAmount: String(l.principalAmount),
        outstandingPrincipal: String(l.outstandingPrincipal),
        totalCollected: String(l.totalCollected),
        status: deriveLoanStatus(l),
        frequency: l.frequency,
        installments: l.installments,
        agent: l.candidate.assignedAgent?.user.name ?? null,
        disbursedAt: l.disbursedAt,
        createdAt: l.createdAt,
        paymentsCount: l._count.payments,
      })),
      total: loans.length,
      totalDisbursed: String(loans.reduce((s, l) => s + l.principalAmount, 0)),
      totalOutstanding: String(loans.reduce((s, l) => s + l.outstandingPrincipal, 0)),
    })
  }

  if (type === 'payments') {
    const payments = await db.payment.findMany({
      where: {
        organizationId: orgId,
        ...(status ? { status: status as any } : {}),
        ...dateFilter('createdAt'),
        ...(agent ? { loan: { candidate: { assignedAgentId: agent } } } : {}),
      },
      orderBy: { createdAt: 'desc' },
      include: {
        loan: { select: { loanNumber: true } },
        candidate: { select: { fullName: true, mobile: true } },
      },
    })
    return respondReport({
      type,
      items: payments.map((p) => ({
        id: p.id,
        paymentNumber: p.paymentNumber,
        amount: String(p.amount),
        method: p.method,
        status: p.status,
        receiptNumber: p.receiptNumber,
        allocatedPrincipal: String(p.allocatedPrincipal),
        allocatedInterest: String(p.allocatedInterest),
        allocatedFees: String(p.allocatedFees),
        loanNumber: p.loan.loanNumber,
        candidateName: p.candidate.fullName,
        candidateMobile: p.candidate.mobile,
        createdAt: p.createdAt,
        allocatedAt: p.allocatedAt,
      })),
      total: payments.length,
      totalAmount: String(payments.reduce((s, p) => s + p.amount, 0)),
    })
  }

  if (type === 'collections') {
    const ccs = await db.payment.findMany({
      where: {
        organizationId: orgId,
        method: 'CASH',
        ...(status ? { status: status as any } : {}),
        ...dateFilter('createdAt'),
        ...(agentUserId ? { recordedById: agentUserId } : {}),
      },
      orderBy: { createdAt: 'desc' },
      include: {
        loan: { select: { loanNumber: true } },
        candidate: { select: { fullName: true, mobile: true } },
        recordedBy: { select: { name: true } },
      },
    })
    return respondReport({
      type,
      items: ccs.map((c) => ({
        id: c.id,
        amount: String(c.amount),
        collectionDate: c.createdAt,
        collectionTime: c.createdAt,
        status: c.status,
        reference: c.reference,
        recordedBy: c.recordedBy?.name,
        loanNumber: c.loan.loanNumber,
        candidateName: c.candidate.fullName,
        candidateMobile: c.candidate.mobile,
      })),
      total: ccs.length,
      totalAmount: String(ccs.reduce((s, c) => s + c.amount, 0)),
    })
  }

  if (type === 'applications') {
    const apps = await db.application.findMany({
      where: {
        organizationId: orgId,
        ...(status ? { status: status as any } : {}),
        ...businessDateFilter('submittedAt', 'createdAt'),
        ...(agent ? { candidate: { assignedAgentId: agent } } : {}),
      },
      orderBy: { createdAt: 'desc' },
      include: { candidate: { select: { fullName: true, mobile: true } } },
    })
    return respondReport({
      type,
      items: apps.map((a) => ({
        id: a.id,
        applicationNumber: a.applicationNumber,
        candidateName: a.candidate.fullName,
        candidateMobile: a.candidate.mobile,
        principalAmount: String(a.principalAmount),
        purpose: a.purpose,
        status: a.status,
        submittedAt: a.submittedAt,
        createdAt: a.createdAt,
      })),
      total: apps.length,
      totalPrincipal: String(apps.reduce((s, a) => s + a.principalAmount, 0)),
    })
  }

  // 'ptps' and its alias 'ptp' share one query and item shape; the alias
  // additionally carries fulfilled / broken / active counts. Both shapes
  // are pinned by tests/reports-ptp.spec.ts.
  if (type === 'ptps' || type === 'ptp') {
    const ptps = await db.ptp.findMany({
      where: {
        agent: { organizationId: orgId },
        ...(status ? { status: status as any } : {}),
        ...dateFilter('promiseDate'),
        ...(agentUserId ? { agentId: agentUserId } : {}),
      },
      orderBy: { createdAt: 'desc' },
      include: {
        candidate: { select: { fullName: true, mobile: true } },
        loan: { select: { loanNumber: true } },
      },
    })
    return respondReport({
      type,
      items: ptps.map((p) => ({
        id: p.id,
        promisedAmount: String(p.promisedAmount),
        promiseDate: p.promiseDate,
        status: p.status,
        notes: p.notes,
        candidateName: p.candidate.fullName,
        loanNumber: p.loan.loanNumber,
        createdAt: p.createdAt,
      })),
      total: ptps.length,
      totalPromised: String(ptps.reduce((s, p) => s + p.promisedAmount, 0)),
      ...(type === 'ptp'
        ? {
            fulfilled: ptps.filter((p) => p.status === 'FULFILLED').length,
            broken: ptps.filter((p) => p.status === 'BROKEN').length,
            active: ptps.filter((p) => p.status === 'ACTIVE').length,
          }
        : {}),
    })
  }

  if (type === 'portfolio') {
    const [loans, totalDisbursedAgg, totalCollectedAgg, outstandingAgg] = await Promise.all([
      db.loan.findMany({
        where: {
          organizationId: orgId,
          ...(status ? { status: storedStatusForDerived(status) as any } : {}),
          ...businessDateFilter('disbursedAt', 'createdAt'),
          ...(agent ? { candidate: { assignedAgentId: agent } } : {}),
        },
        orderBy: { createdAt: 'desc' },
        include: {
          candidate: { select: { fullName: true, mobile: true, assignedAgent: { include: { user: { select: { name: true } } } } } },
          schedule: nextUnpaidSchedule,
          _count: { select: { payments: true, schedule: true } },
        },
      }),
      db.loan.aggregate({ where: { organizationId: orgId }, _sum: { principalAmount: true } }),
      db.payment.aggregate({ where: { organizationId: orgId, status: 'ALLOCATED' }, _sum: { amount: true } }),
      db.loan.aggregate({ where: { organizationId: orgId, status: 'ACTIVE' }, _sum: { outstandingPrincipal: true, outstandingInterest: true, outstandingFees: true } }),
    ])
    const visible = loans.filter(matchesDerivedStatus)
    return success({
      type,
      summary: {
        totalLoans: visible.length,
        activeLoans: visible.filter((l) => deriveLoanStatus(l) === 'ACTIVE').length,
        closedLoans: visible.filter((l) => deriveLoanStatus(l) === 'CLOSED').length,
        defaultedLoans: visible.filter((l) => deriveLoanStatus(l) === 'DEFAULTED').length,
        totalDisbursed: String(totalDisbursedAgg._sum.principalAmount || 0),
        totalCollected: String(totalCollectedAgg._sum.amount || 0),
        outstandingPrincipal: String(outstandingAgg._sum.outstandingPrincipal || 0),
        outstandingInterest: String(outstandingAgg._sum.outstandingInterest || 0),
        outstandingFees: String(outstandingAgg._sum.outstandingFees || 0),
        collectionRate: (totalDisbursedAgg._sum.principalAmount || 0) > 0
          ? Math.round((((totalCollectedAgg._sum.amount || 0) / (totalDisbursedAgg._sum.principalAmount || 0)) * 1000)) / 10
          : 0,
      },
      items: visible.map((l) => ({
        id: l.id,
        loanNumber: l.loanNumber,
        candidateName: l.candidate.fullName,
        candidateMobile: l.candidate.mobile,
        agent: l.candidate.assignedAgent?.user.name ?? null,
        principalAmount: String(l.principalAmount),
        totalRepayable: String(l.totalRepayable),
        outstandingPrincipal: String(l.outstandingPrincipal),
        outstandingInterest: String(l.outstandingInterest),
        totalCollected: String(l.totalCollected),
        status: deriveLoanStatus(l),
        frequency: l.frequency,
        installments: l.installments,
        paymentsCount: l._count.payments,
        scheduleCount: l._count.schedule,
        disbursedAt: l.disbursedAt,
        createdAt: l.createdAt,
      })),
    })
  }

  if (type === 'overdue') {
    const overdueInstallments = await db.installment.findMany({
      where: {
        status: 'OVERDUE',
        ...dateFilter('dueDate'),
        loan: {
          organizationId: orgId,
          ...(agent ? { candidate: { assignedAgentId: agent } } : {}),
          ...(status ? { status: status as any } : {}),
        },
      },
      orderBy: { dueDate: 'asc' },
      include: {
        loan: {
          select: {
            id: true, loanNumber: true,
            candidate: { select: { id: true, fullName: true, mobile: true, assignedAgent: { include: { user: { select: { name: true } } } } } },
          },
        },
      },
    })
    const items = overdueInstallments.map((i) => {
      const daysOverdue = Math.floor((Date.now() - i.dueDate.getTime()) / (1000 * 60 * 60 * 24))
      return {
        id: i.id,
        loanId: i.loanId,
        loanNumber: i.loan.loanNumber,
        candidateId: i.loan.candidate.id,
        candidateName: i.loan.candidate.fullName,
        candidateMobile: i.loan.candidate.mobile,
        agent: i.loan.candidate.assignedAgent?.user.name ?? null,
        installmentNumber: i.installmentNumber,
        dueDate: i.dueDate,
        daysOverdue,
        principalComponent: String(i.principalComponent),
        interestComponent: String(i.interestComponent),
        feesComponent: String(i.feesComponent),
        totalDue: String(i.totalDue),
        paidAmount: String(i.paidAmount),
        outstandingAmount: String(Math.max(0, i.totalDue - i.paidAmount)),
        status: i.status,
      }
    })
    const totalOutstanding = items.reduce((s, i) => s + Number(i.outstandingAmount), 0)
    const aging = {
      d0_7: items.filter((i) => i.daysOverdue <= 7).length,
      d8_30: items.filter((i) => i.daysOverdue > 7 && i.daysOverdue <= 30).length,
      d31_60: items.filter((i) => i.daysOverdue > 30 && i.daysOverdue <= 60).length,
      d61_90: items.filter((i) => i.daysOverdue > 60 && i.daysOverdue <= 90).length,
      d90_plus: items.filter((i) => i.daysOverdue > 90).length,
    }
    return success({
      type,
      items,
      total: items.length,
      totalOutstanding: String(totalOutstanding),
      aging,
    })
  }

  if (type === 'agent_performance') {
    const agents = await db.agentProfile.findMany({
      where: { organizationId: orgId, ...(agent ? { id: agent } : {}) },
      include: {
        user: { select: { id: true, name: true, email: true, phone: true } },
        candidates: { select: { id: true } },
        tasks: { select: { id: true, status: true } },
      },
    })
    const items = await Promise.all(agents.map(async (a) => {
      const [tasksCompleted, ptpCreated, ptpFulfilled, ptpBroken, collectionAgg, outstandingAgg] = await Promise.all([
        db.collectionTask.count({ where: { assignedToId: a.id, status: 'RESOLVED' } }),
        db.ptp.count({ where: { agentId: a.user.id } }),
        db.ptp.count({ where: { agentId: a.user.id, status: 'FULFILLED' } }),
        db.ptp.count({ where: { agentId: a.user.id, status: 'BROKEN' } }),
        db.payment.aggregate({
          where: { loan: { candidate: { assignedAgentId: a.id } }, status: 'ALLOCATED' },
          _sum: { amount: true },
        }),
        db.loan.aggregate({
          where: { candidate: { assignedAgentId: a.id }, status: 'ACTIVE' },
          _sum: { outstandingPrincipal: true },
        }),
      ])
      return {
        id: a.id,
        name: a.user.name,
        email: a.user.email,
        employeeCode: a.employeeCode,
        zone: a.zone,
        assignedCandidates: a.candidates.length,
        tasksAssigned: a.tasks.length,
        tasksCompleted,
        ptpCreated,
        ptpFulfilled,
        ptpBroken,
        collectionAmount: String(collectionAgg._sum.amount || 0),
        outstandingAssigned: String(outstandingAgg._sum.outstandingPrincipal || 0),
        successRate: ptpCreated > 0 ? Math.round((ptpFulfilled / ptpCreated) * 1000) / 10 : 0,
      }
    }))
    return success({
      type,
      items,
      total: items.length,
      totalCollected: String(items.reduce((s, i) => s + Number(i.collectionAmount), 0)),
      totalOutstanding: String(items.reduce((s, i) => s + Number(i.outstandingAssigned), 0)),
    })
  }

  if (type === 'reconciliation') {
    const runs = await db.reconciliationRun.findMany({
      where: { organizationId: orgId, ...dateFilter('createdAt') },
      orderBy: { createdAt: 'desc' },
      take: 100,
    })
    const exceptions = await db.reconciliationException.findMany({
      where: { organizationId: orgId, resolvedAt: null, ...dateFilter('createdAt') },
      orderBy: { createdAt: 'desc' },
      take: 100,
    })
    return success({
      type,
      runs: runs.map((r) => ({
        id: r.id,
        runNumber: r.runNumber,
        periodStart: r.periodStart,
        periodEnd: r.periodEnd,
        totalExpected: String(r.totalExpected),
        totalCaptured: String(r.totalCaptured),
        totalAllocated: String(r.totalAllocated),
        exceptionsCount: r.exceptionsCount,
        status: r.status,
        createdAt: r.createdAt,
      })),
      exceptions: exceptions.map((e) => ({
        id: e.id,
        type: e.type,
        severity: e.severity,
        description: e.description,
        reference: e.reference,
        resolvedAt: e.resolvedAt,
        createdAt: e.createdAt,
      })),
      runsCount: runs.length,
      openExceptionsCount: exceptions.length,
    })
  }

  if (type === 'audit') {
    const where = {
      organizationId: orgId,
      ...(status ? { action: status as any } : {}),
      ...dateFilter('createdAt'),
      ...(agentUserId ? { userId: agentUserId } : {}),
    }
    const [items, total] = await Promise.all([
      db.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: 100,
        include: { user: { select: { name: true, email: true } } },
      }),
      db.auditLog.count({ where }),
    ])
    return success({
      type,
      items: items.map((a) => ({
        id: a.id,
        action: a.action,
        entityType: a.entityType,
        entityId: a.entityId,
        description: a.description,
        metadata: a.metadata,
        ipAddress: a.ipAddress,
        user: a.user ? { name: a.user.name, email: a.user.email } : null,
        createdAt: a.createdAt,
      })),
      total,
    })
  }

  if (type === 'disbursement') {
    const disbursements = await db.disbursement.findMany({
      where: {
        loan: { organizationId: orgId, ...(status ? { status: status as any } : {}) },
        ...dateFilter('initiatedAt'),
      },
      orderBy: { initiatedAt: 'desc' },
      include: {
        loan: { select: { loanNumber: true, candidate: { select: { fullName: true, mobile: true } } } },
        initiatedBy: { select: { name: true, email: true } },
      },
    })
    return success({
      type,
      items: disbursements.map((d) => ({
        id: d.id,
        loanNumber: d.loan.loanNumber,
        candidateName: d.loan.candidate.fullName,
        candidateMobile: d.loan.candidate.mobile,
        method: d.method,
        amount: String(d.amount),
        reference: d.reference,
        notes: d.notes,
        proofUrl: d.proofUrl,
        status: d.status,
        initiatedBy: d.initiatedBy.name,
        initiatedAt: d.initiatedAt,
        completedAt: d.completedAt,
      })),
      total: disbursements.length,
      totalAmount: String(disbursements.reduce((s, d) => s + d.amount, 0)),
      completed: disbursements.filter((d) => d.status === 'COMPLETED').length,
      pending: disbursements.filter((d) => d.status === 'INITIATED').length,
    })
  }

  return badRequest(`Unknown report type: ${type}`)
})
