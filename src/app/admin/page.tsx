'use client'

import * as React from 'react'
import Link from 'next/link'
import dynamic from 'next/dynamic'
import { motion } from 'framer-motion'
import {
  Banknote, Wallet, AlertTriangle, Landmark, Activity,
  FileText, Clock, ArrowRight, Plus, QrCode, FileCheck, ShieldCheck,
} from 'lucide-react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { StatusBadge, formatStatus, statusToVariant } from '@/components/ui/status-badge'
import { Button } from '@/components/ui/button'
import { FadeIn, StaggerContainer, StaggerItem, EmptyState } from '@/components/ui/motion'
import { Skeleton } from '@/components/ui/skeleton'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { toast } from 'sonner'
import { api } from '@/lib/api-client'
import { formatPaiseToINR, formatPaiseToINRShort } from '@/lib/money'
import { cn } from '@/lib/utils'

const PortfolioTrendChart = dynamic(() => import('@/components/charts/portfolio-trend-chart'), { ssr: false, loading: () => (<div className="h-full w-full animate-pulse rounded-xl bg-muted/40" aria-hidden="true" />) })

interface DashboardKPIs {
  totalDisbursed: string
  outstandingPrincipal: string
  totalCollected: string
  totalOverdue: string
  activeLoans: number
  completedLoans: number
  pendingApplications: number
  overdueLoans: number
  collectionRate: number
  appsWaitingReview: number
  loansReadyForDisbursement: number
  paymentsDueToday: number
  paymentsOverdue: number
  ptpDueToday: number
  brokenPtp: number
  pendingCashVerification: number
  totalLoans: number
  overdueInstallmentsCount: number
  dueTodayAmount: string
}

interface AIInsight {
  id: string
  signalType: string
  level: 'HIGH' | 'MEDIUM' | 'LOW'
  title: string
  candidateId?: string
  candidateName?: string
  loanId?: string
  loanNumber?: string
  reasons: string[]
  suggestedAction?: string
}

interface AnalyticsData {
  disbursementTrend: { label: string; value: number }[]
  collectionTrend: { label: string; value: number }[]
  outstandingTrend: { label: string; value: number }[]
  overdueTrend: { label: string; value: number }[]
  overdueAging: { bucket: string; count: number; amount: number }[]
  collectionByMethod: { method: string; amount: string; count: number }[]
}

interface AuditItem {
  id: string
  action: string
  entityType: string
  entityId?: string
  description: string
  user?: { name: string; email: string } | null
  createdAt: string
}

interface RecentPayment {
  id: string
  loanNumber: string
  candidateName: string
  amount: string
  method: string
  status: string
  createdAt: string
}

const alertColor: Record<string, string> = {
  HIGH: 'bg-destructive text-destructive-text',
  MEDIUM: 'bg-warning text-warning-text',
  LOW: 'bg-info text-info-text',
}

const activityIcon: Record<string, React.ReactNode> = {
  Application: <FileText className="h-3.5 w-3.5" />,
  Loan: <Landmark className="h-3.5 w-3.5" />,
  Payment: <Wallet className="h-3.5 w-3.5" />,
  Ptp: <Clock className="h-3.5 w-3.5" />,
  Escalation: <AlertTriangle className="h-3.5 w-3.5" />,
  CashCollection: <Banknote className="h-3.5 w-3.5" />,
  Disbursement: <Banknote className="h-3.5 w-3.5" />,
  User: <Activity className="h-3.5 w-3.5" />,
}

const activityTint: Record<string, string> = {
  Application: 'bg-info/15 text-info-text',
  Loan: 'bg-primary/15 text-primary',
  Payment: 'bg-success/15 text-success-text',
  Ptp: 'bg-warning/15 text-warning-text',
  Escalation: 'bg-destructive/15 text-destructive-text',
  CashCollection: 'bg-warning/15 text-warning-text',
  Disbursement: 'bg-success/15 text-success-text',
  User: 'bg-muted text-muted-foreground',
  CREATE: 'bg-info/15 text-info-text',
  APPROVE: 'bg-success/15 text-success-text',
  REJECT: 'bg-destructive/15 text-destructive-text',
  DISBURSE: 'bg-success/15 text-success-text',
  ALLOCATE: 'bg-primary/15 text-primary',
  LOGIN: 'bg-muted text-muted-foreground',
  REFUND: 'bg-warning/15 text-warning-text',
  CORRECT: 'bg-warning/15 text-warning-text',
  PTP_CREATE: 'bg-warning/15 text-warning-text',
  PTP_UPDATE: 'bg-warning/15 text-warning-text',
  ESCALATE: 'bg-destructive/15 text-destructive-text',
  REVOKE: 'bg-warning/15 text-warning-text',
  SUBMIT: 'bg-info/15 text-info-text',
  VERIFY: 'bg-success/15 text-success-text',
}

function timeAgo(dateStr: string): string {
  const d = new Date(dateStr)
  const diff = Date.now() - d.getTime()
  const sec = Math.floor(diff / 1000)
  if (sec < 60) return `${sec}s ago`
  const min = Math.floor(sec / 60)
  if (min < 60) return `${min}m ago`
  const hr = Math.floor(min / 60)
  if (hr < 24) return `${hr}h ago`
  const day = Math.floor(hr / 24)
  if (day < 7) return `${day}d ago`
  return d.toLocaleDateString('en-IN', { month: 'short', day: 'numeric' })
}

// Real agent assignment for a dashboard alert: pick an active agent and
// PATCH the candidate (PATCH /api/owner/candidates/[id]). Assignment is
// what every agent-side ownership check keys off, so this has immediate
// effect — the previous button only showed a success toast and did nothing.
function AssignAgentControl({ candidateId, candidateName }: { candidateId: string; candidateName?: string }) {
  const [agentId, setAgentId] = React.useState('')
  const queryClient = useQueryClient()
  const { data: agentsData, isError: agentsError, refetch: refetchAgents } = useQuery({
    queryKey: ['owner-agents-list'],
    queryFn: () => api.get<{ items: { id: string; name: string; isActive: boolean }[] }>('/api/owner/agents'),
    staleTime: 60 * 1000,
  })
  const agents = (agentsData?.items ?? []).filter((a) => a.isActive)
  const mutation = useMutation({
    mutationFn: () => api.patch(`/api/owner/candidates/${candidateId}`, { assignedAgentId: agentId }),
    onSuccess: () => {
      toast.success('Agent assigned', { description: `${candidateName ?? 'Candidate'} has been assigned.` })
      queryClient.invalidateQueries({ queryKey: ['owner-dashboard'] })
      queryClient.invalidateQueries({ queryKey: ['owner-analytics'] })
    },
    onError: (e: Error) => toast.error('Assignment failed', { description: e.message }),
  })

  if (agentsError) {
    return (
      <div className="flex items-center gap-2" role="alert">
        <span className="text-xs text-destructive-text">Could not load agents.</span>
        <Button size="sm" variant="outline" className="min-h-[44px] sm:min-h-8" onClick={() => refetchAgents()}>Retry</Button>
      </div>
    )
  }

  return (
    <div className="flex items-center gap-2">
      <select
        aria-label={`Assign an agent to ${candidateName ?? 'candidate'}`}
        value={agentId}
        onChange={(e) => setAgentId(e.target.value)}
        className="h-8 max-w-[150px] rounded-lg border border-border bg-background px-2 text-xs focus:outline-none focus:ring-2 focus:ring-primary/30"
      >
        <option value="">Select agent…</option>
        {agents.map((a) => (
          <option key={a.id} value={a.id}>{a.name}</option>
        ))}
      </select>
      <Button
        size="sm"
        className="min-h-[44px] sm:min-h-8"
        disabled={!agentId || mutation.isPending}
        onClick={() => mutation.mutate()}
      >
        {mutation.isPending ? 'Assigning…' : 'Assign agent'}
      </Button>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Halo presentation primitives (owner-dashboard redesign).            */
/* Colours are the approved mockup's: deep green #0A3D2C is the ink,   */
/* cards are white on a #F4F4F6 canvas, colour is rationed to data.    */
/* Small-text greys/greens are darkened one step from the mockup so    */
/* every text pairing clears 4.5:1.                                    */
/* ------------------------------------------------------------------ */

const HALO_CARD = 'rounded-[24px] bg-white dark:bg-card shadow-[0_1px_3px_rgba(20,35,28,0.05)]'
const HALO_LABEL = 'text-[#5F6B64] dark:text-muted-foreground'

type ChipTone = 'mint' | 'amber' | 'grey' | 'red'

const CHIP_TONES: Record<ChipTone, string> = {
  mint: 'bg-[#E7F7EE] text-[#157347] dark:bg-emerald-400/15 dark:text-emerald-300',
  amber: 'bg-[#FDF0DC] text-[#92400E] dark:bg-amber-400/15 dark:text-amber-300',
  grey: 'bg-[#F1F1F3] text-[#5B5F65] dark:bg-muted dark:text-muted-foreground',
  red: 'bg-[#FDECEC] text-[#B3261E] dark:bg-destructive/15 dark:text-red-300',
}

function Chip({ tone, children }: { tone: ChipTone; children: React.ReactNode }) {
  return (
    <span className={cn('inline-block rounded-full px-2.5 py-0.5 text-[11px] sm:text-[11.5px] font-bold whitespace-nowrap', CHIP_TONES[tone])}>
      {children}
    </span>
  )
}

function HaloKpi({ label, value, chip, note }: {
  label: string
  value: string
  chip?: { tone: ChipTone; text: string }
  note?: string
}) {
  return (
    <div className={cn(HALO_CARD, 'p-4 sm:p-5 h-full')}>
      <p className={cn('text-[10px] sm:text-[11.5px] font-semibold uppercase tracking-[0.05em]', HALO_LABEL)}>{label}</p>
      <p className="mt-1.5 sm:mt-2 text-xl sm:text-[29px] leading-none font-extrabold tracking-tight tabular-nums text-[#14231C] dark:text-foreground">{value}</p>
      {(chip || note) && (
        <div className="mt-2.5 flex items-center gap-1.5 flex-wrap">
          {chip && <Chip tone={chip.tone}>{chip.text}</Chip>}
          {note && <span className={cn('text-[11px] sm:text-[11.5px]', HALO_LABEL)}>{note}</span>}
        </div>
      )}
    </div>
  )
}

function CardHead({ title, sub, right }: { title: string; sub?: string; right?: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div>
        <h3 className="text-[15.5px] font-bold tracking-tight text-[#14231C] dark:text-foreground">{title}</h3>
        {sub && <p className={cn('text-xs mt-0.5', HALO_LABEL)}>{sub}</p>}
      </div>
      {right}
    </div>
  )
}

/** Halo bar chart: monthly collections as ghost bars with the strongest
 *  month picked out in deep green with a pill tooltip (the mockup's
 *  signature move). Data is the analytics API's monthly collectionTrend. */
function CollectionsBars({ data }: { data: { label: string; value: number }[] }) {
  const total = data.reduce((s, d) => s + d.value, 0)
  const max = Math.max(0, ...data.map((d) => d.value))
  const selIdx = max > 0 ? data.findIndex((d) => d.value === max) : -1
  if (total === 0) {
    return <div className="h-full flex items-center justify-center text-sm text-muted-foreground">No collections recorded in the last 6 months</div>
  }
  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-1 items-end gap-2 sm:gap-3.5 border-b border-dotted border-[#D8D8DC] dark:border-border px-1 pt-9">
        {data.map((d, i) => (
          <div
            key={d.label}
            className={cn('relative flex-1 rounded-t-[9px]', i === selIdx ? 'bg-[#0A3D2C]' : 'bg-[#E7EBE8] dark:bg-muted')}
            style={{ height: `${Math.max(2, (d.value / max) * 100)}%` }}
          >
            {i === selIdx && (
              <span className="absolute -top-8 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-[#0A3D2C] px-2.5 py-1 text-[11px] font-bold text-[#FAF7F0]">
                {formatPaiseToINR(d.value)}
              </span>
            )}
          </div>
        ))}
      </div>
      <div className="flex gap-2 sm:gap-3.5 px-1 pt-2">
        {data.map((d, i) => (
          <span key={d.label} className={cn('flex-1 text-center text-[11px] font-semibold', i === selIdx ? 'text-[#14231C] dark:text-foreground' : HALO_LABEL)}>
            {d.label}
          </span>
        ))}
      </div>
    </div>
  )
}

const METHOD_LABELS: Record<string, string> = {
  CASH: 'Cash',
  ONLINE_UPI: 'UPI',
  ONLINE_NETBANKING: 'Net banking',
  ONLINE_CARD: 'Card',
  BANK_TRANSFER: 'Bank transfer',
}

const DONUT_COLORS = ['#0A3D2C', '#5B809C', '#34D399', '#E8B84B', '#A5AAAE']

/** Thick-ring donut of collections by payment method — the analytics
 *  API's collectionByMethod aggregation, in the mockup's donut style. */
function MethodDonut({ data }: { data: { method: string; amount: string; count: number }[] }) {
  const rows = data
    .map((d) => ({ ...d, amt: Number(d.amount) }))
    .filter((d) => d.amt > 0)
    .sort((a, b) => b.amt - a.amt)
  const total = rows.reduce((s, d) => s + d.amt, 0)
  const totalCount = rows.reduce((s, d) => s + d.count, 0)
  if (total === 0) {
    return <p className="text-sm text-muted-foreground py-8 text-center">No collections recorded yet.</p>
  }
  const segs = rows.map((d, i) => ({
    ...d,
    pct: (d.amt / total) * 100,
    color: DONUT_COLORS[i % DONUT_COLORS.length],
    offset: 25 - rows.slice(0, i).reduce((s, x) => s + (x.amt / total) * 100, 0),
  }))
  return (
    <div className="flex items-center gap-4 sm:gap-5">
      <svg width="118" height="118" viewBox="0 0 42 42" className="shrink-0" role="img" aria-label={`Collections by method, total ${formatPaiseToINRShort(total)}`}>
        <circle cx="21" cy="21" r="15.9" fill="none" stroke="#ECEEF0" strokeWidth="6" />
        {segs.map((s) => (
          <circle
            key={s.method}
            cx="21" cy="21" r="15.9" fill="none"
            stroke={s.color} strokeWidth="6"
            strokeDasharray={`${s.pct} ${100 - s.pct}`}
            strokeDashoffset={s.offset}
          />
        ))}
        <text x="21" y="20" textAnchor="middle" fontSize="6" fontWeight="800" className="fill-[#14231C] dark:fill-foreground">{formatPaiseToINRShort(total)}</text>
        <text x="21" y="26.5" textAnchor="middle" fontSize="3.6" className="fill-[#5F6B64] dark:fill-muted-foreground">{totalCount} payments</text>
      </svg>
      <div className="flex-1 min-w-0">
        {segs.map((s) => (
          <div key={s.method} className="flex items-center gap-2 py-[5px] text-[12.5px]">
            <span className="h-[9px] w-[9px] rounded-[3px] shrink-0" style={{ background: s.color }} />
            <span className="truncate">{METHOD_LABELS[s.method] ?? s.method}</span>
            <b className="ml-auto tabular-nums">{formatPaiseToINRShort(s.amt)}</b>
            <span className={cn('w-[38px] text-right tabular-nums', HALO_LABEL)}>{s.pct.toFixed(0)}%</span>
          </div>
        ))}
      </div>
    </div>
  )
}

const AGEING_COLORS = ['#5B809C', '#E8B84B', '#D97706', '#B45309', 'var(--destructive)']

/** Overdue ageing as the mockup's stacked segmented bar + legend. Same
 *  buckets, counts and amounts the recharts bar chart showed. */
function AgeingBar({ data }: { data: { bucket: string; count: number; amount: number }[] }) {
  const totalAmt = data.reduce((s, d) => s + d.amount, 0)
  return (
    <div>
      <div className="flex h-3.5 rounded-full overflow-hidden bg-[#ECEEF0] dark:bg-muted" role="img" aria-label="Overdue amount by ageing bucket">
        {totalAmt > 0 && data.map((d, i) => (
          d.amount > 0 ? (
            <div key={d.bucket} style={{ width: `${(d.amount / totalAmt) * 100}%`, background: AGEING_COLORS[i % AGEING_COLORS.length] }} />
          ) : null
        ))}
      </div>
      <div className="mt-2">
        {data.map((d, i) => (
          <div key={d.bucket} className="flex items-center gap-2 py-[5px] text-[12.5px]">
            <span className="h-[9px] w-[9px] rounded-[3px] shrink-0" style={{ background: AGEING_COLORS[i % AGEING_COLORS.length] }} />
            <span>{d.bucket}</span>
            <span className={HALO_LABEL}>· {d.count} overdue</span>
            <b className="ml-auto tabular-nums">{formatPaiseToINRShort(d.amount)}</b>
            <span className={cn('w-[38px] text-right tabular-nums', HALO_LABEL)}>
              {totalAmt > 0 ? `${((d.amount / totalAmt) * 100).toFixed(0)}%` : '—'}
            </span>
          </div>
        ))}
      </div>
      {totalAmt === 0 && (
        <p className="text-xs text-muted-foreground mt-2">No overdue installments right now.</p>
      )}
    </div>
  )
}

function paymentChipTone(status: string): ChipTone {
  if (status === 'ALLOCATED' || status === 'VERIFIED') return 'mint'
  if (status === 'FAILED' || status === 'REJECTED') return 'red'
  return 'grey'
}

export default function AdminDashboardPage() {

  const { data: kpis, isLoading: kpiLoading, isError: kpiError, refetch: refetchKpis } = useQuery({
    queryKey: ['owner-dashboard'],
    queryFn: () => api.get<DashboardKPIs>('/api/owner/dashboard'),
  })

  const { data: aiData, isLoading: aiLoading, isError: aiError, refetch: refetchAi } = useQuery({
    queryKey: ['owner-ai-insights'],
    queryFn: () => api.get<{ items: AIInsight[]; total: number; highCount: number; mediumCount: number; lowCount: number }>('/api/owner/ai-insights'),
  })

  const { data: analyticsData, isLoading: analyticsLoading, isError: analyticsError, refetch: refetchAnalytics } = useQuery({
    queryKey: ['owner-analytics'],
    queryFn: () => api.get<AnalyticsData>('/api/owner/analytics'),
  })

  const { data: auditData, isLoading: auditLoading, isError: auditError, refetch: refetchAudit } = useQuery({
    queryKey: ['owner-audit-recent'],
    queryFn: () => api.get<{ items: AuditItem[]; total: number }>('/api/owner/audit?page=1&pageSize=8'),
  })

  const { data: paymentsData, isLoading: paymentsLoading, isError: paymentsError, refetch: refetchPayments } = useQuery({
    queryKey: ['owner-payments-recent'],
    queryFn: () => api.get<{ items: RecentPayment[]; total: number }>('/api/owner/payments?page=1&pageSize=5'),
  })

  const aiAlerts = aiData?.items ?? []
  const recentPayments = paymentsData?.items ?? []
  const recentActivity = (auditData?.items ?? [])
    .filter((a) => a.action !== 'LOGIN')
    .slice(0, 6).map((a) => ({
    id: a.id,
    type: a.entityType,
    action: a.action,
    title: a.description.split(' ').slice(0, 6).join(' '),
    description: a.description,
    actor: a.user?.name ?? 'System',
    timestamp: timeAgo(a.createdAt),
  }))

  // Portfolio trend chart data (combine three trends)
  const portfolioTrend = (analyticsData?.disbursementTrend ?? []).map((d, i) => ({
    label: d.label,
    disbursed: d.value,
    collected: analyticsData?.collectionTrend[i]?.value ?? 0,
    outstanding: analyticsData?.outstandingTrend[i]?.value ?? 0,
  }))

  const collectionTrend = analyticsData?.collectionTrend ?? []
  const collectionTotal = collectionTrend.reduce((s, d) => s + d.value, 0)
  const collectionAvg = collectionTrend.length ? Math.round(collectionTotal / collectionTrend.length) : 0

  // Overdue aging — real buckets from /api/owner/analytics (computed
  // server-side from open OVERDUE installments). The zero array is only
  // the loading placeholder before analytics arrive.
  const overdueAging = analyticsData?.overdueAging ?? [
    { bucket: '1-7 days', count: 0, amount: 0 },
    { bucket: '8-15 days', count: 0, amount: 0 },
    { bucket: '16-30 days', count: 0, amount: 0 },
    { bucket: '31-60 days', count: 0, amount: 0 },
    { bucket: '60+ days', count: 0, amount: 0 },
  ]

  return (
    <div className="flex flex-col gap-3.5 sm:gap-4">
      {/* Heading (same title, description and Reports action as before) */}
      <div className="order-0 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h1 className="text-[22px] sm:text-2xl font-extrabold tracking-tight text-[#14231C] dark:text-foreground">Owner Dashboard</h1>
          <p className={cn('text-[13px] mt-1', HALO_LABEL)}>Disbursements, collections, overdue loans and recent activity.</p>
        </div>
        <Button asChild variant="outline" size="sm" className="min-h-[44px] sm:min-h-9 rounded-full self-start sm:self-auto">
          <Link href="/admin/reports"><FileCheck className="h-4 w-4" /> Reports</Link>
        </Button>
      </div>

      {/* KPI grid — first on phones (per the phone mockup), second on desktop.
          All eight KPIs are the dashboard API's; chips/notes are other real
          fields from the same payload, never invented deltas. */}
      {kpiError ? (
        <div className={cn(HALO_CARD, 'order-1 lg:order-2 p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border border-destructive/30')}>
          <div className="flex items-center gap-3">
            <AlertTriangle className="h-5 w-5 text-destructive-text flex-shrink-0" />
            <div>
              <p className="text-sm font-semibold">Failed to load dashboard metrics</p>
              <p className="text-xs text-muted-foreground">Please check your connection and try again.</p>
            </div>
          </div>
          <Button variant="outline" size="sm" onClick={() => refetchKpis()} className="min-h-[44px] sm:min-h-9 rounded-full">
            Retry
          </Button>
        </div>
      ) : (
      <StaggerContainer className="order-1 lg:order-2 grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-2.5 sm:gap-3" role={kpiLoading ? 'status' : undefined} aria-label={kpiLoading ? 'Loading dashboard KPIs' : undefined}>
        {kpiLoading || !kpis ? (
          Array.from({ length: 8 }).map((_, i) => (
            <StaggerItem key={i}>
              <div className={cn(HALO_CARD, 'p-4 sm:p-5 space-y-2')}>
                <Skeleton className="h-4 w-24" /><Skeleton className="h-7 w-20" /><Skeleton className="h-3 w-16" />
              </div>
            </StaggerItem>
          ))
        ) : (
          <>
            <StaggerItem>
              <HaloKpi
                label="Total Disbursed"
                value={formatPaiseToINRShort(Number(kpis.totalDisbursed))}
                note={`Across ${kpis.activeLoans + kpis.completedLoans} loans`}
              />
            </StaggerItem>
            <StaggerItem>
              <HaloKpi
                label="Outstanding Principal"
                value={formatPaiseToINRShort(Number(kpis.outstandingPrincipal))}
                note={`On ${kpis.activeLoans} active loans`}
              />
            </StaggerItem>
            <StaggerItem>
              <HaloKpi
                label="Total Collected"
                value={formatPaiseToINRShort(Number(kpis.totalCollected))}
                note={`Collection rate ${kpis.collectionRate.toFixed(1)}%`}
              />
            </StaggerItem>
            <StaggerItem>
              <HaloKpi
                label="Total Overdue"
                value={formatPaiseToINRShort(Number(kpis.totalOverdue))}
                chip={{ tone: 'amber', text: `${kpis.paymentsOverdue} installments` }}
              />
            </StaggerItem>
            <StaggerItem>
              <HaloKpi
                label="Active Loans"
                value={String(kpis.activeLoans)}
                chip={{ tone: 'grey', text: `${kpis.completedLoans} completed` }}
              />
            </StaggerItem>
            <StaggerItem>
              <HaloKpi
                label="Collection Rate"
                value={`${kpis.collectionRate.toFixed(1)}%`}
                note="of disbursed principal"
              />
            </StaggerItem>
            <StaggerItem>
              <HaloKpi
                label="Pending Applications"
                value={String(kpis.pendingApplications)}
                chip={{ tone: 'grey', text: `${kpis.appsWaitingReview} awaiting review` }}
              />
            </StaggerItem>
            <StaggerItem>
              <HaloKpi
                label="Overdue Loans"
                value={String(kpis.overdueLoans)}
                note="with overdue installments"
              />
            </StaggerItem>
          </>
        )}
      </StaggerContainer>
      )}

      {/* Quick actions — the same three destinations the old strip card
          carried, plus Collections, as the mockup's 4-up tile row. */}
      <FadeIn className="order-2 lg:order-1">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
          <Link
            href="/admin/create-loan"
            className="rounded-[20px] bg-[#0A3D2C] text-[#FAF7F0] p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center gap-2.5 shadow-[0_1px_3px_rgba(20,35,28,0.05)] min-h-[44px]"
          >
            <span className="h-9 w-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <Plus className="h-[18px] w-[18px]" />
            </span>
            <span>
              <span className="block text-[13.5px] font-semibold leading-tight">Create Loan</span>
              <span className="hidden sm:block text-[11px] text-[#FAF7F0]/70 mt-0.5">Originate a loan</span>
            </span>
          </Link>
          <Link
            href="/admin/create-loan"
            className={cn(HALO_CARD, 'rounded-[20px] p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center gap-2.5 min-h-[44px]')}
          >
            <span className="h-9 w-9 rounded-xl bg-[#F1F1F3] dark:bg-muted text-[#0A3D2C] dark:text-primary flex items-center justify-center shrink-0">
              <QrCode className="h-[18px] w-[18px]" />
            </span>
            <span>
              <span className="block text-[13.5px] font-semibold leading-tight">Generate QR Link</span>
              <span className="hidden sm:block text-[11px] text-[#5F6B64] dark:text-muted-foreground mt-0.5">Share an application link</span>
            </span>
          </Link>
          <Link
            href="/admin/applications"
            className={cn(HALO_CARD, 'rounded-[20px] p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center gap-2.5 min-h-[44px]')}
          >
            <span className="h-9 w-9 rounded-xl bg-[#F1F1F3] dark:bg-muted text-[#0A3D2C] dark:text-primary flex items-center justify-center shrink-0">
              <FileText className="h-[18px] w-[18px]" />
            </span>
            <span>
              <span className="block text-[13.5px] font-semibold leading-tight">Review Applications</span>
              <span className="hidden sm:block text-[11px] text-[#5F6B64] dark:text-muted-foreground mt-0.5">Review pending applications</span>
            </span>
          </Link>
          <Link
            href="/admin/collections"
            className={cn(HALO_CARD, 'rounded-[20px] p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center gap-2.5 min-h-[44px]')}
          >
            <span className="h-9 w-9 rounded-xl bg-[#F1F1F3] dark:bg-muted text-[#0A3D2C] dark:text-primary flex items-center justify-center shrink-0">
              <Wallet className="h-[18px] w-[18px]" />
            </span>
            <span>
              <span className="block text-[13.5px] font-semibold leading-tight">Collections</span>
              <span className="hidden sm:block text-[11px] text-[#5F6B64] dark:text-muted-foreground mt-0.5">Verify cash &amp; track PTPs</span>
            </span>
          </Link>
        </div>
      </FadeIn>

      {/* Collections by month + collections by method */}
      <div className="order-3 grid grid-cols-1 lg:grid-cols-3 gap-3 sm:gap-4">
        <FadeIn className="lg:col-span-2">
          <div className={cn(HALO_CARD, 'p-5 sm:p-6 h-full')}>
            <CardHead
              title="Collections by Month"
              sub={analyticsData ? `Avg ${formatPaiseToINRShort(collectionAvg)} / month · last 6 months` : 'Last 6 months'}
              right={analyticsData && collectionTotal > 0 ? <Chip tone="grey">Total {formatPaiseToINRShort(collectionTotal)}</Chip> : undefined}
            />
            <div className="h-[240px] sm:h-[260px] mt-2">
              {analyticsLoading ? (
                <div className="h-full flex items-center justify-center text-sm text-muted-foreground" role="status" aria-label="Loading collections chart">
                  Loading chart…
                </div>
              ) : analyticsError ? (
                <div className="h-full flex flex-col items-center justify-center gap-2 text-center">
                  <p className="text-sm text-destructive-text font-medium">Failed to load analytics</p>
                  <Button variant="outline" size="sm" onClick={() => refetchAnalytics()} className="min-h-[44px] sm:min-h-9 rounded-full">
                    Retry
                  </Button>
                </div>
              ) : (
                <CollectionsBars data={collectionTrend} />
              )}
            </div>
          </div>
        </FadeIn>

        <FadeIn delay={0.1}>
          <div className={cn(HALO_CARD, 'p-5 sm:p-6 h-full')}>
            <CardHead title="Collections by Method" sub="All allocated payments" />
            <div className="mt-4">
              {analyticsLoading ? (
                <div className="py-8 flex items-center justify-center text-sm text-muted-foreground" role="status" aria-label="Loading collections by method">
                  Loading…
                </div>
              ) : analyticsError ? (
                <div className="py-8 flex flex-col items-center justify-center gap-2 text-center">
                  <p className="text-sm text-destructive-text font-medium">Failed to load analytics</p>
                  <Button variant="outline" size="sm" onClick={() => refetchAnalytics()} className="min-h-[44px] sm:min-h-9 rounded-full">
                    Retry
                  </Button>
                </div>
              ) : (
                <MethodDonut data={analyticsData?.collectionByMethod ?? []} />
              )}
            </div>
          </div>
        </FadeIn>
      </div>

      {/* Portfolio trend + overdue ageing */}
      <div className="order-4 grid grid-cols-1 lg:grid-cols-3 gap-3 sm:gap-4">
        <FadeIn className="lg:col-span-2">
          <div className={cn(HALO_CARD, 'p-5 sm:p-6 h-full')}>
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pb-2">
              <div>
                <h3 className="text-[15.5px] font-bold tracking-tight text-[#14231C] dark:text-foreground">Portfolio Trend</h3>
                <p className={cn('text-xs mt-0.5', HALO_LABEL)}>Disbursed vs Collected vs Outstanding (₹)</p>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-[10px] sm:text-xs">
                <Legend4 color="var(--chart-1)" label="Disbursed" />
                <Legend4 color="var(--chart-2)" label="Collected" />
                <Legend4 color="var(--chart-3)" label="Outstanding" />
              </div>
            </div>
            <div className="h-[260px] sm:h-[300px]">
              {analyticsLoading ? (
                <div className="h-full flex items-center justify-center text-sm text-muted-foreground" role="status" aria-label="Loading portfolio trend chart">
                  Loading chart…
                </div>
              ) : analyticsError ? (
                <div className="h-full flex flex-col items-center justify-center gap-2 text-center">
                  <p className="text-sm text-destructive-text font-medium">Failed to load analytics</p>
                  <Button variant="outline" size="sm" onClick={() => refetchAnalytics()} className="min-h-[44px] sm:min-h-9 rounded-full">
                    Retry
                  </Button>
                </div>
              ) : portfolioTrend.length === 0 ? (
                <div className="h-full flex items-center justify-center text-sm text-muted-foreground">No trend data available yet</div>
              ) : (
                <PortfolioTrendChart data={portfolioTrend} />
              )}
            </div>
          </div>
        </FadeIn>

        <FadeIn delay={0.1}>
          <div className={cn(HALO_CARD, 'p-5 sm:p-6 h-full')}>
            <CardHead title="Overdue Aging" sub="Buckets by days past due" />
            <div className="mt-4">
              <AgeingBar data={overdueAging} />
            </div>
          </div>
        </FadeIn>
      </div>

      {/* Risk alerts + recent activity */}
      <div className="order-5 grid grid-cols-1 lg:grid-cols-2 gap-3 sm:gap-4">
        <FadeIn>
          <div className={cn(HALO_CARD, 'p-5 sm:p-6 h-full')}>
            <div className="flex items-center justify-between gap-3 flex-wrap pb-3">
              <div className="flex items-center gap-2.5">
                <div className="h-9 w-9 rounded-[11px] bg-[#F1F1F3] dark:bg-muted text-[#0A3D2C] dark:text-primary flex items-center justify-center">
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-[15.5px] font-bold tracking-tight text-[#14231C] dark:text-foreground">Risk alerts</h3>
                  <p className={cn('text-xs', HALO_LABEL)}>Overdue loans, broken promises-to-pay and missed installments</p>
                </div>
              </div>
              <StatusBadge variant="AI_HIGH">{aiAlerts.length} active</StatusBadge>
            </div>
            <div className="space-y-3 max-h-[440px] overflow-y-auto no-scrollbar">
              {aiLoading ? (
                <div className="space-y-3" role="status" aria-label="Loading risk alerts">
                  {Array.from({ length: 3 }).map((_, i) => (
                    <Skeleton key={i} className="h-24 w-full rounded-2xl" />
                  ))}
                </div>
              ) : aiError ? (
                <div className="py-8 flex flex-col items-center justify-center gap-2 text-center">
                  <p className="text-sm text-destructive-text font-medium">Failed to load risk alerts</p>
                  <Button variant="outline" size="sm" onClick={() => refetchAi()} className="min-h-[44px] sm:min-h-9 rounded-full">
                    Retry
                  </Button>
                </div>
              ) : aiAlerts.length === 0 ? (
                <EmptyState
                  icon={<ShieldCheck className="h-6 w-6" />}
                  title="No risk alerts"
                  description="Nothing needs attention right now. Alerts appear here when a loan goes overdue, a promise-to-pay is broken, or installments are missed repeatedly."
                />
              ) : (
                aiAlerts.map((a) => (
                  <motion.div
                    key={a.id}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="rounded-[20px] bg-[#F8F8F9] dark:bg-muted/40 p-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                          <StatusBadge variant={statusToVariant(a.level) as any} dot={false}>{a.level}</StatusBadge>
                          <p className="text-sm font-semibold truncate">{a.title}</p>
                        </div>
                        {(a.candidateName || a.loanNumber) && (
                          <p className="text-xs text-muted-foreground mb-2">
                            {a.candidateName && <span className="font-medium text-foreground">{a.candidateName}</span>}
                            {a.candidateName && a.loanNumber && ' · '}
                            {a.loanNumber}
                          </p>
                        )}
                        <ul className="space-y-1 mb-3">
                          {a.reasons.map((r, i) => (
                            <li key={i} className="text-xs text-muted-foreground flex items-start gap-1.5">
                              <span className={cn('mt-1.5 h-1.5 w-1.5 rounded-full flex-shrink-0', alertColor[a.level] || 'bg-muted-foreground')} />
                              <span>{r}</span>
                            </li>
                          ))}
                        </ul>
                        {a.suggestedAction && (
                          <div className="rounded-lg bg-white dark:bg-background/50 px-2.5 py-1.5 text-xs">
                            <span className="text-muted-foreground">Suggested: </span>
                            <span className="font-medium text-foreground">{a.suggestedAction}</span>
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="mt-3 flex flex-wrap justify-end gap-2">
                      {a.loanId && (
                        <Button size="sm" variant="outline" asChild className="min-h-[44px] sm:min-h-8">
                          <Link href={`/admin/loans/${a.loanId}`}>View loan</Link>
                        </Button>
                      )}
                      {a.candidateId && (
                        <AssignAgentControl candidateId={a.candidateId} candidateName={a.candidateName} />
                      )}
                    </div>
                  </motion.div>
                ))
              )}
            </div>
          </div>
        </FadeIn>

        <FadeIn delay={0.05}>
          <div className={cn(HALO_CARD, 'p-5 sm:p-6 h-full')}>
            <CardHead title="Recent Activity" sub="Live audit log across the platform" />
            <div className="max-h-[440px] overflow-y-auto no-scrollbar mt-3">
              {auditLoading ? (
                <div className="space-y-3" role="status" aria-label="Loading recent activity">
                  {Array.from({ length: 4 }).map((_, i) => (
                    <Skeleton key={i} className="h-14 w-full rounded-xl" />
                  ))}
                </div>
              ) : auditError ? (
                <div className="py-8 flex flex-col items-center justify-center gap-2 text-center">
                  <p className="text-sm text-destructive-text font-medium">Failed to load recent activity</p>
                  <Button variant="outline" size="sm" onClick={() => refetchAudit()} className="min-h-[44px] sm:min-h-9 rounded-full">
                    Retry
                  </Button>
                </div>
              ) : recentActivity.length === 0 ? (
                <EmptyState icon={<Activity className="h-6 w-6" />} title="No activity yet" description="Audit log events will appear here as actions occur." />
              ) : (
                <div className="relative">
                  <div className="absolute left-[18px] top-2 bottom-2 w-px bg-[#ECECEF] dark:bg-border" />
                  <ul className="space-y-3">
                    {recentActivity.map((a) => (
                      <li key={a.id} className="flex items-start gap-3">
                        <div className={cn('relative z-10 h-8 w-8 rounded-full flex items-center justify-center flex-shrink-0 ring-4 ring-white dark:ring-card', activityTint[a.action] || activityTint[a.type] || 'bg-muted text-muted-foreground')}>
                          {activityIcon[a.type] || <Activity className="h-3.5 w-3.5" />}
                        </div>
                        <div className="min-w-0 flex-1 pt-0.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="text-sm font-medium truncate">{a.title}</p>
                          </div>
                          <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{a.description}</p>
                          <div className="flex items-center gap-2 mt-1.5 text-[11px] text-muted-foreground">
                            <Avatar className="h-4 w-4">
                              <AvatarFallback className="text-[8px] bg-muted">{a.actor.split(' ').map(p => p[0]).join('').slice(0, 2).toUpperCase()}</AvatarFallback>
                            </Avatar>
                            <span className="truncate">{a.actor}</span>
                            <span>·</span>
                            <span className="whitespace-nowrap">{a.timestamp}</span>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        </FadeIn>
      </div>

      {/* Recent collections — latest payments from the existing owner
          payments API, in the mockup's list style. */}
      <FadeIn className="order-6">
        <div className={cn(HALO_CARD, 'p-5 sm:p-6')}>
          <CardHead
            title="Recent Collections"
            sub="Latest payments across the organisation"
            right={<Link href="/admin/payments" className="text-[12.5px] font-semibold text-[#0A3D2C] dark:text-primary whitespace-nowrap">See all →</Link>}
          />
          <div className="mt-2">
            {paymentsLoading ? (
              <div className="space-y-3 pt-2" role="status" aria-label="Loading recent collections">
                {Array.from({ length: 3 }).map((_, i) => (
                  <Skeleton key={i} className="h-12 w-full rounded-xl" />
                ))}
              </div>
            ) : paymentsError ? (
              <div className="py-8 flex flex-col items-center justify-center gap-2 text-center">
                <p className="text-sm text-destructive-text font-medium">Failed to load recent collections</p>
                <Button variant="outline" size="sm" onClick={() => refetchPayments()} className="min-h-[44px] sm:min-h-9 rounded-full">
                  Retry
                </Button>
              </div>
            ) : recentPayments.length === 0 ? (
              <EmptyState icon={<Banknote className="h-6 w-6" />} title="No collections yet" description="Payments recorded by agents will appear here." />
            ) : (
              <ul>
                {recentPayments.map((p) => (
                  <li key={p.id} className="flex items-center gap-3 py-[11px] border-b border-[#F1F1F3] dark:border-border/60 last:border-b-0">
                    <span className="h-[38px] w-[38px] rounded-full bg-[#EFF4F1] dark:bg-primary/10 text-[#0A3D2C] dark:text-primary flex items-center justify-center text-[12.5px] font-bold shrink-0">
                      {p.candidateName.split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase()}
                    </span>
                    <div className="min-w-0">
                      <p className="text-[13.5px] font-semibold truncate">{p.candidateName}</p>
                      <p className={cn('text-[11.5px] truncate', HALO_LABEL)}>
                        {p.loanNumber} · {METHOD_LABELS[p.method] ?? p.method} · {timeAgo(p.createdAt)}
                      </p>
                    </div>
                    <div className="ml-auto text-right shrink-0">
                      <b className="text-sm tabular-nums">{formatPaiseToINR(Number(p.amount))}</b>
                      <span className="block mt-1">
                        <Chip tone={paymentChipTone(p.status)}>{formatStatus(p.status)}</Chip>
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </FadeIn>

      {/* Operational summary */}
      <FadeIn className="order-7">
        <div className={cn(HALO_CARD, 'p-5 sm:p-6')}>
          <CardHead title="Operational Snapshot" sub="Workflow counters across teams" />
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 mt-4">
            {[
              { label: 'Apps awaiting review', value: kpis?.appsWaitingReview ?? 0, href: '/admin/applications', tint: 'text-warning-text' },
              { label: 'Loans ready for disb.', value: kpis?.loansReadyForDisbursement ?? 0, href: '/admin/loans?status=PENDING_DISBURSEMENT', tint: 'text-info-text' },
              { label: 'Payments due today', value: kpis?.paymentsDueToday ?? 0, href: '/admin/payments', tint: 'text-info-text' },
              { label: 'PTP due today', value: kpis?.ptpDueToday ?? 0, href: '/admin/collections', tint: 'text-warning-text' },
              { label: 'Broken PTPs', value: kpis?.brokenPtp ?? 0, href: '/admin/collections', tint: 'text-destructive-text' },
              { label: 'Pending cash verify', value: kpis?.pendingCashVerification ?? 0, href: '/admin/collections', tint: 'text-warning-text' },
            ].map((s) => (
              <Link
                key={s.label}
                href={s.href}
                className="rounded-[20px] bg-[#F8F8F9] dark:bg-muted/40 p-4 transition-all group flex flex-col justify-between min-h-[44px] hover:shadow-[0_2px_10px_rgba(20,35,28,0.07)]"
              >
                <p className={cn('text-xs', HALO_LABEL)}>{s.label}</p>
                <p className={cn('text-2xl font-bold tabular-nums mt-1', s.tint)}>{s.value}</p>
                <div className="flex items-center gap-1 mt-3 text-xs font-medium text-primary group-hover:underline">
                  View <ArrowRight className="h-3.5 w-3.5" />
                </div>
              </Link>
            ))}
          </div>
        </div>
      </FadeIn>
    </div>
  )
}

function Legend4({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-muted-foreground">
      <span className="h-2 w-2 rounded-full" style={{ background: color }} />
      {label}
    </span>
  )
}
