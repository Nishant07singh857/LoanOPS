'use client'

import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  BarChart3, FileText, Landmark, FileCheck, Wallet, AlertTriangle, ClipboardList,
  Filter, Download, Play, RefreshCw,
} from 'lucide-react'
import { SectionHeading } from '@/components/ui/section-heading'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { FadeIn, StaggerContainer, StaggerItem, EmptyState } from '@/components/ui/motion'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import { StatusBadge, formatStatus } from '@/components/ui/status-badge'
import { QueryError } from '@/components/ui/query-error'
import { formatEnumLabel } from '@/lib/status'
import { formatDateIN } from '@/lib/format-date'
import { toast } from 'sonner'
import { api } from '@/lib/api-client'
import { formatPaiseToINR, formatPaiseToINRShort } from '@/lib/money'

import { cn } from '@/lib/utils'

// Maps UI report keys → API report type
const REPORT_TYPES = [
  { key: 'loans', label: 'Loans Report', desc: 'All loans with status breakdown', icon: Landmark, tint: 'text-success-text bg-success/10' },
  { key: 'applications', label: 'Applications Report', desc: 'Submitted, approved, rejected stats', icon: FileText, tint: 'text-info-text bg-info/10' },
  { key: 'payments', label: 'Payments Report', desc: 'Online vs cash, by method', icon: FileCheck, tint: 'text-success-text bg-success/10' },
  { key: 'collections', label: 'Collections Report', desc: 'Cash verification and PTP stats', icon: Wallet, tint: 'text-warning-text bg-warning/10' },
  { key: 'ptps', label: 'PTP Report', desc: 'Promise-to-pay fulfillment metrics', icon: ClipboardList, tint: 'text-warning-text bg-warning/10' },
]

// Status options per report type — mirrors the API's per-type
// allowlist (src/app/api/owner/reports/route.ts). One fixed list for
// all five types let the UI construct invalid combinations the API
// correctly 422s (e.g. PTPs + ALLOCATED).
const STATUS_OPTIONS: Record<string, string[]> = {
  loans: ['PENDING_DISBURSEMENT', 'ACTIVE', 'OVERDUE', 'CLOSED', 'DEFAULTED', 'WRITTEN_OFF'],
  applications: ['DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'REJECTED', 'INFORMATION_REQUESTED'],
  payments: ['INITIATED', 'PENDING_VERIFICATION', 'VERIFIED', 'ALLOCATED', 'FAILED', 'REJECTED'],
  collections: ['INITIATED', 'PENDING_VERIFICATION', 'VERIFIED', 'ALLOCATED', 'FAILED', 'REJECTED'],
  ptps: ['ACTIVE', 'FULFILLED', 'BROKEN', 'CANCELLED'],
}

interface AgentRow {
  id: string
  name: string
  zone?: string | null
}

export default function ReportsPage() {
  const [active, setActive] = React.useState<string>('loans')
  const [dateRange, setDateRange] = React.useState<string>('30d')
  const [agent, setAgent] = React.useState<string>('all')
  const [status, setStatus] = React.useState<string>('all')
  const [downloading, setDownloading] = React.useState(false)

  const { data: agentsData, isError: agentsError, refetch: refetchAgents } = useQuery({
    queryKey: ['owner-agents-for-reports'],
    queryFn: () => api.get<{ items: AgentRow[] }>('/api/owner/agents'),
  })
  const agents = agentsData?.items ?? []

  // Build date range params
  const { from, to } = React.useMemo(() => {
    const now = new Date()
    const to = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
    let from: Date | null = null
    if (dateRange === '7d') from = new Date(now.getTime() - 7 * 24 * 3600 * 1000)
    else if (dateRange === '30d') from = new Date(now.getTime() - 30 * 24 * 3600 * 1000)
    else if (dateRange === '90d') from = new Date(now.getTime() - 90 * 24 * 3600 * 1000)
    else if (dateRange === 'mtd') from = new Date(now.getFullYear(), now.getMonth(), 1)
    else if (dateRange === 'ytd') from = new Date(now.getFullYear(), 0, 1)
    return { from, to }
  }, [dateRange])

  const params = new URLSearchParams({ type: active })
  if (from) params.set('from', from.toISOString().slice(0, 10))
  if (to) params.set('to', to.toISOString().slice(0, 10))
  if (agent !== 'all') params.set('agent', agent)
  if (status !== 'all') params.set('status', status)

  const { data, isLoading, isFetching, isError, refetch } = useQuery({
    queryKey: ['owner-report', active, from?.toISOString(), to?.toISOString(), agent, status],
    queryFn: () => api.get<any>(`/api/owner/reports?${params.toString()}`),
    enabled: ['loans', 'applications', 'payments', 'collections', 'ptps'].includes(active),
  })

  const items: any[] = data?.items ?? []

  const generate = async (key: string, label: string) => {
    if (active !== key) {
      setActive(key)
      if (status !== 'all' && !(STATUS_OPTIONS[key] ?? []).includes(status)) setStatus('all')
      toast(`Generating ${label}...`, { description: 'Preview updates with the current filters.' })
      return
    }
    const result = await refetch()
    if (result.isError) {
      toast.error(`Could not generate ${label}`, { description: 'Please check your connection and try again.' })
    } else {
      toast.success(`${label} updated`, { description: 'Preview updated with latest filtered records.' })
    }
  }

  const downloadExcel = async () => {
    // The server builds the .xlsx from the same query + filters as this
    // preview (format=xlsx on the reports API), so the file always
    // matches the on-screen report. An empty report still downloads —
    // a workbook with the title, headers and totals, and no data rows.
    // Fetch (not a bare anchor) so a server/session failure surfaces as
    // an error toast instead of a silent no-download.
    setDownloading(true)
    try {
      const exportParams = new URLSearchParams(params)
      exportParams.set('format', 'xlsx')
      const response = await fetch(`/api/owner/reports?${exportParams.toString()}`, {
        credentials: 'same-origin',
      })
      if (!response.ok) {
        const payload = await response.json().catch(() => null)
        throw new Error(payload?.error?.message || 'Excel download failed. Please try again.')
      }
      const blob = await response.blob()
      const disposition = response.headers.get('Content-Disposition') ?? ''
      const filename = disposition.match(/filename="([^"]+)"/)?.[1] ?? 'report.xlsx'
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = filename
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
      toast.success('Excel download started', {
        description: `${REPORT_TYPES.find((r) => r.key === active)?.label} with the current filters.`,
      })
    } catch (err) {
      toast.error('Could not download Excel', {
        description: err instanceof Error ? err.message : 'Please try again.',
      })
    } finally {
      setDownloading(false)
    }
  }

  return (
    <div className="space-y-6">
      <SectionHeading
        title="Reports"
        description="Generate and export operational and financial reports."
        icon={<BarChart3 className="h-5 w-5" />}
      />

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        {/* Filter sidebar */}
        <FadeIn className="lg:col-span-1">
          <Card className="shadow-premium lg:sticky lg:top-20">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm flex items-center gap-2"><Filter className="h-4 w-4" /> Filters</CardTitle>
              <CardDescription>Refine report scope</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {agentsError && (
                <QueryError
                  compact
                  title="Could not load agents"
                  description="The agent filter is unavailable until this loads."
                  onRetry={() => refetchAgents()}
                />
              )}
              <div>
                <Label htmlFor="report-date-range">Date Range</Label>
                <Select value={dateRange} onValueChange={setDateRange}>
                  <SelectTrigger id="report-date-range" className="w-full h-11 mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="7d">Last 7 days</SelectItem>
                    <SelectItem value="30d">Last 30 days</SelectItem>
                    <SelectItem value="90d">Last 90 days</SelectItem>
                    <SelectItem value="mtd">Month to date</SelectItem>
                    <SelectItem value="ytd">Year to date</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="report-agent">Agent</Label>
                <Select value={agent} onValueChange={setAgent}>
                  <SelectTrigger id="report-agent" className="w-full h-11 mt-1"><SelectValue placeholder="All agents" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All agents</SelectItem>
                    {agents.map((a) => (
                      <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="report-status">Status</Label>
                <Select value={status} onValueChange={setStatus}>
                  <SelectTrigger id="report-status" className="w-full h-11 mt-1"><SelectValue placeholder="Any status" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Any status</SelectItem>
                    {(STATUS_OPTIONS[active] ?? []).map((value) => (
                      <SelectItem key={value} value={value}>{formatStatus(value)}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="w-full h-11"
                onClick={() => { setDateRange('30d'); setAgent('all'); setStatus('all') }}
              >
                Reset Filters
              </Button>
            </CardContent>
          </Card>
        </FadeIn>

        {/* Report cards + preview */}
        <div className="lg:col-span-3 space-y-6">
          <StaggerContainer className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {REPORT_TYPES.map((r) => {
              const Icon = r.icon
              const isActive = active === r.key
              return (
                <StaggerItem key={r.key}>
                  <Card
                    className={cn(
                      'shadow-premium transition-all hover:border-primary/40 hover:shadow-glow',
                      isActive && 'border-primary ring-2 ring-primary/20'
                    )}
                  >
                    <CardContent className="p-4">
                      <div className="flex items-start gap-3">
                        <div className={cn('h-10 w-10 rounded-xl flex items-center justify-center flex-shrink-0', r.tint)}>
                          <Icon className="h-5 w-5" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold">{r.label}</p>
                          <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{r.desc}</p>
                        </div>
                      </div>
                      <Button
                        size="sm"
                        variant={isActive ? 'default' : 'outline'}
                        className="w-full mt-3 h-11"
                        aria-pressed={isActive}
                        aria-label={`Generate ${r.label}`}
                        onClick={() => generate(r.key, r.label)}
                      >
                        <Play className="h-3.5 w-3.5" /> Generate
                      </Button>
                    </CardContent>
                  </Card>
                </StaggerItem>
              )
            })}
          </StaggerContainer>

          {/* Sample preview */}
          <FadeIn>
            <Card className="shadow-premium">
              <CardHeader className="pb-2 flex-row flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base">{REPORT_TYPES.find((r) => r.key === active)?.label} — Preview</CardTitle>
                  <CardDescription>
                    {isLoading ? 'Loading…' : isFetching ? 'Updating…' : `${items.length} records`}
                  </CardDescription>
                </div>
                <Button size="sm" className="rounded-full min-h-[44px] sm:min-h-10 px-5 bg-[#0A3D2C] text-[#FAF7F0] hover:bg-[#0A3D2C]/90 dark:bg-primary dark:text-primary-foreground" disabled={isLoading || isError || downloading} onClick={downloadExcel}>
                  <Download className="h-4 w-4" /> {downloading ? 'Downloading…' : 'Download Excel'}
                </Button>
              </CardHeader>
              <CardContent>
                {isLoading ? (
                  <div className="space-y-3">
                    {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-12 w-full" />)}
                  </div>
                ) : isError ? (
                  <div className="py-8 flex flex-col items-center text-center gap-3">
                    <AlertTriangle className="h-8 w-8 text-destructive-text" />
                    <div>
                      <p className="font-semibold text-sm">Failed to load report</p>
                      <p className="text-xs text-muted-foreground mt-0.5">Please check your connection and try again.</p>
                    </div>
                    <Button variant="outline" size="sm" className="h-11" onClick={() => refetch()}>
                      <RefreshCw className="h-4 w-4" /> Retry
                    </Button>
                  </div>
                ) : items.length === 0 ? (
                  <EmptyState icon={<FileText className="h-6 w-6" />} title="No records found" description="Adjust filters and try a different report type." />
                ) : active === 'loans' ? (
                  <div className="overflow-x-auto table-scroll w-full">
                    <Table className="min-w-[820px]">
                      <TableHeader>
                        <TableRow className="bg-muted/40">
                          <TableHead className="pl-6">Loan #</TableHead>
                          <TableHead>Candidate</TableHead>
                          <TableHead className="">Agent</TableHead>
                          <TableHead className="text-right">Principal</TableHead>
                          <TableHead className="text-right">Outstanding</TableHead>
                          <TableHead className="">Status</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {items.map((l: any) => (
                          <TableRow key={l.id}>
                            <TableCell className="pl-6 font-mono text-xs text-primary font-semibold">{l.loanNumber}</TableCell>
                            <TableCell>{l.candidateName}</TableCell>
                            <TableCell className="text-xs">{l.agent ?? '—'}</TableCell>
                            <TableCell className="text-right tabular-nums">{formatPaiseToINR(Number(l.principalAmount))}</TableCell>
                            <TableCell className="text-right tabular-nums">{formatPaiseToINR(Number(l.outstandingPrincipal))}</TableCell>
                            <TableCell className=""><StatusBadge variant={l.status}>{formatStatus(l.status)}</StatusBadge></TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                ) : active === 'applications' ? (
                  <div className="overflow-x-auto table-scroll w-full">
                    <Table className="min-w-[720px]">
                      <TableHeader>
                        <TableRow className="bg-muted/40">
                          <TableHead className="pl-6">App #</TableHead>
                          <TableHead>Candidate</TableHead>
                          <TableHead className="text-right">Amount</TableHead>
                          <TableHead className="">Purpose</TableHead>
                          <TableHead>Status</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {items.map((a: any) => (
                          <TableRow key={a.id}>
                            <TableCell className="pl-6 font-mono text-xs text-primary font-semibold">{a.applicationNumber}</TableCell>
                            <TableCell>{a.candidateName}</TableCell>
                            <TableCell className="text-right tabular-nums">{formatPaiseToINR(Number(a.principalAmount))}</TableCell>
                            <TableCell className="text-xs text-muted-foreground max-w-[200px] truncate">{a.purpose}</TableCell>
                            <TableCell><StatusBadge variant={a.status}>{formatStatus(a.status)}</StatusBadge></TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                ) : active === 'payments' ? (
                  <div className="overflow-x-auto table-scroll w-full">
                    <Table className="min-w-[780px]">
                      <TableHeader>
                        <TableRow className="bg-muted/40">
                          <TableHead className="pl-6">Payment #</TableHead>
                          <TableHead>Candidate</TableHead>
                          <TableHead className="">Loan</TableHead>
                          <TableHead className="text-right">Amount</TableHead>
                          <TableHead className="">Method</TableHead>
                          <TableHead>Status</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {items.map((p: any) => (
                          <TableRow key={p.id}>
                            <TableCell className="pl-6 font-mono text-xs text-primary font-semibold">{p.paymentNumber}</TableCell>
                            <TableCell>{p.candidateName}</TableCell>
                            <TableCell className="font-mono text-xs">{p.loanNumber}</TableCell>
                            <TableCell className="text-right tabular-nums">{formatPaiseToINR(Number(p.amount))}</TableCell>
                            <TableCell className="text-xs">{formatEnumLabel(p.method)}</TableCell>
                            <TableCell><StatusBadge variant={p.status}>{formatStatus(p.status)}</StatusBadge></TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                ) : active === 'collections' ? (
                  <div className="overflow-x-auto table-scroll w-full">
                    <Table className="min-w-[700px]">
                      <TableHeader>
                        <TableRow className="bg-muted/40">
                          <TableHead className="pl-6">Loan</TableHead>
                          <TableHead>Candidate</TableHead>
                          <TableHead className="">Recorded By</TableHead>
                          <TableHead className="text-right">Amount</TableHead>
                          <TableHead>Status</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {items.map((c: any) => (
                          <TableRow key={c.id}>
                            <TableCell className="pl-6 font-mono text-xs">{c.loanNumber}</TableCell>
                            <TableCell>{c.candidateName}</TableCell>
                            <TableCell className="text-xs">{c.recordedBy}</TableCell>
                            <TableCell className="text-right tabular-nums">{formatPaiseToINR(Number(c.amount))}</TableCell>
                            <TableCell><StatusBadge variant={c.status}>{formatStatus(c.status)}</StatusBadge></TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                ) : active === 'ptps' ? (
                  <div className="overflow-x-auto table-scroll w-full">
                    <Table className="min-w-[700px]">
                      <TableHeader>
                        <TableRow className="bg-muted/40">
                          <TableHead className="pl-6">Loan</TableHead>
                          <TableHead>Candidate</TableHead>
                          <TableHead className="text-right">Promised</TableHead>
                          <TableHead className="">Promise Date</TableHead>
                          <TableHead>Status</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {items.map((p: any) => (
                          <TableRow key={p.id}>
                            <TableCell className="pl-6 font-mono text-xs">{p.loanNumber}</TableCell>
                            <TableCell>{p.candidateName}</TableCell>
                            <TableCell className="text-right tabular-nums">{formatPaiseToINR(Number(p.promisedAmount))}</TableCell>
                            <TableCell className="text-xs">{formatDateIN(p.promiseDate)}</TableCell>
                            <TableCell><StatusBadge variant={p.status}>{formatStatus(p.status)}</StatusBadge></TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                ) : null}

                {data?.total !== undefined && (
                  <div className="px-4 py-3 mt-3 border-t border-border text-xs text-muted-foreground flex flex-wrap gap-3 justify-between">
                    <span>Total records: <strong>{data.total}</strong></span>
                    {data.totalDisbursed != null && <span>Total Disbursed: <strong>{formatPaiseToINRShort(Number(data.totalDisbursed))}</strong></span>}
                    {data.totalOutstanding != null && <span>Total Outstanding: <strong>{formatPaiseToINRShort(Number(data.totalOutstanding))}</strong></span>}
                    {data.totalAmount != null && <span>Total Amount: <strong>{formatPaiseToINRShort(Number(data.totalAmount))}</strong></span>}
                    {data.totalPrincipal != null && <span>Total Principal: <strong>{formatPaiseToINRShort(Number(data.totalPrincipal))}</strong></span>}
                    {data.totalPromised != null && <span>Total Promised: <strong>{formatPaiseToINRShort(Number(data.totalPromised))}</strong></span>}
                  </div>
                )}
              </CardContent>
            </Card>
          </FadeIn>
        </div>
      </div>
    </div>
  )
}
