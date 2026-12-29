'use client'

import * as React from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { UserCog, ArrowUpDown, Target, CheckCircle2, XCircle, Phone, ChevronRight, Plus, UserX, UserCheck } from 'lucide-react'
import { SectionHeading } from '@/components/ui/section-heading'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { FadeIn, StaggerContainer, StaggerItem, EmptyState } from '@/components/ui/motion'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import {
  Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription, SheetFooter,
} from '@/components/ui/sheet'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { toast } from 'sonner'
import { api } from '@/lib/api-client'
import { formatPaiseToINR, formatPaiseToINRShort } from '@/lib/money'
import { cn } from '@/lib/utils'

interface AgentRow {
  id: string
  userId: string
  name: string
  email: string
  phone?: string | null
  employeeCode?: string | null
  zone?: string | null
  isActive: boolean
  tasksAssigned: number
  tasksCompleted: number
  followUps: number
  ptpCreated: number
  ptpFulfilled: number
  ptpBroken: number
  collectionAmount: string
  outstandingAssigned: string
  assignedCandidatesCount: number
  successRate: number
}

type SortKey = 'name' | 'tasksCompleted' | 'collectionAmount' | 'successRate' | 'ptpFulfilled'

export default function AgentsPage() {
  const [sortKey, setSortKey] = React.useState<SortKey>('collectionAmount')
  const [sortDir, setSortDir] = React.useState<'asc' | 'desc'>('desc')
  const [selected, setSelected] = React.useState<AgentRow | null>(null)
  
  const [createOpen, setCreateOpen] = React.useState(false)
  const [confirmToggle, setConfirmToggle] = React.useState<AgentRow | null>(null)
  const queryClient = useQueryClient()

  const toggleActiveMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      api.patch<{ id: string; isActive: boolean; sessionsRevoked: number }>(`/api/owner/agents/${id}`, { isActive }),
    onSuccess: (_data, vars) => {
      toast.success(vars.isActive ? 'Agent reactivated' : 'Agent deactivated', {
        description: vars.isActive
          ? 'The agent can sign in again.'
          : 'Login is disabled and any live session was signed out. Assignments and history are unchanged.',
      })
      queryClient.invalidateQueries({ queryKey: ['owner-agents'] })
      setConfirmToggle(null)
      setSelected(null)
    },
    onError: (err: any) => {
      toast.error('Could not update agent status', { description: err.message })
    },
  })

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['owner-agents'],
    queryFn: () => api.get<{ items: AgentRow[] }>('/api/owner/agents'),
  })

  const createMutation = useMutation({
    mutationFn: (newAgent: any) => api.post('/api/owner/agents', newAgent),
    onSuccess: () => {
      toast.success('Agent created')
      queryClient.invalidateQueries({ queryKey: ['owner-agents'] })
      setCreateOpen(false)
    },
    onError: (err: any) => {
      toast.error('Failed to create agent', { description: err.message })
    }
  })

  const agents = data?.items ?? []

  const sorted = [...agents].sort((a, b) => {
    if (sortKey === 'name') {
      return sortDir === 'asc' ? a.name.localeCompare(b.name) : b.name.localeCompare(a.name)
    }
    const av = Number(a[sortKey])
    const bv = Number(b[sortKey])
    return sortDir === 'asc' ? av - bv : bv - av
  })

  const toggleSort = (k: SortKey) => {
    if (sortKey === k) setSortDir(sortDir === 'asc' ? 'desc' : 'asc')
    else { setSortKey(k); setSortDir('desc') }
  }

  const totalCollection = agents.reduce((s, a) => s + Number(a.collectionAmount), 0)
  const avgSuccess = agents.length ? agents.reduce((s, a) => s + a.successRate, 0) / agents.length : 0
  const totalPtpFulfilled = agents.reduce((s, a) => s + a.ptpFulfilled, 0)
  const totalPtpCreated = agents.reduce((s, a) => s + a.ptpCreated, 0)
  const ptpFulfillmentPct = totalPtpCreated > 0 ? Math.round((totalPtpFulfilled / totalPtpCreated) * 100) : 0

  return (
    <div className="space-y-6">
      <SectionHeading
        title="Agent Performance"
        description="Track collection efficiency, PTP fulfillment, and zone-wise workload."
        icon={<UserCog className="h-5 w-5" />}
        action={
          <Button size="sm" onClick={() => setCreateOpen(true)} className="min-h-[44px] sm:min-h-8">
            <Plus className="h-4 w-4 mr-2" /> Create Agent
          </Button>
        }
      />

      {/* Summary strip */}
      <StaggerContainer className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
        <StaggerItem>
          <Card className="shadow-premium"><CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Active Agents</p>
            <p className="text-2xl font-bold tabular-nums">{isLoading || isError ? '—' : (agents.filter((a) => a.isActive).length)}</p>
          </CardContent></Card>
        </StaggerItem>
        <StaggerItem>
          <Card className="shadow-premium"><CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Total Collected</p>
            <p className="text-2xl font-bold tabular-nums text-success-text">{isLoading || isError ? '—' : (formatPaiseToINRShort(totalCollection))}</p>
          </CardContent></Card>
        </StaggerItem>
        <StaggerItem>
          <Card className="shadow-premium"><CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Avg Success Rate</p>
            <p className="text-2xl font-bold tabular-nums">{isLoading || isError ? '—' : `${avgSuccess.toFixed(1)}%`}</p>
          </CardContent></Card>
        </StaggerItem>
        <StaggerItem>
          <Card className="shadow-premium"><CardContent className="p-4">
            <p className="text-xs text-muted-foreground">PTP Fulfillment</p>
            <p className="text-2xl font-bold tabular-nums">{isLoading || isError ? '—' : `${ptpFulfillmentPct}%`}</p>
          </CardContent></Card>
        </StaggerItem>
      </StaggerContainer>

      {/* Table */}
      <FadeIn>
        <Card className="shadow-premium">
          <CardHeader className="pb-2"><CardTitle className="text-base">Agents</CardTitle><CardDescription>Click an agent to view detailed breakdown</CardDescription></CardHeader>
          <CardContent>
            {isLoading ? (
              <div className="space-y-3" role="status" aria-label="Loading agents">
                {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-14 w-full" />)}
              </div>
            ) : isError ? (
              <div className="py-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-destructive-text">Failed to load agents</p>
                  <p className="text-xs text-muted-foreground mt-0.5">Could not fetch agent performance metrics. Please try again.</p>
                </div>
                <Button variant="outline" size="sm" onClick={() => refetch()} className="min-h-[44px] sm:min-h-8">
                  Retry
                </Button>
              </div>
            ) : agents.length === 0 ? (
              <EmptyState icon={<UserCog className="h-6 w-6" />} title="No agents found" description="No agent profiles exist for this organization." />
            ) : (
              <>
                <div className="hidden md:block overflow-x-auto table-scroll w-full">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-muted/40">
                        <TableHead className="pl-6">
                          <SortBtn label="Agent" active={sortKey === 'name'} dir={sortDir} onClick={() => toggleSort('name')} />
                        </TableHead>
                        <TableHead>Zone</TableHead>
                        <TableHead className="text-center">
                          <SortBtn label="Tasks" active={sortKey === 'tasksCompleted'} dir={sortDir} onClick={() => toggleSort('tasksCompleted')} />
                        </TableHead>
                        <TableHead className="text-center">Follow-ups</TableHead>
                        <TableHead className="text-center">PTP</TableHead>
                        <TableHead className="text-center">
                          <SortBtn label="Fulfilled" active={sortKey === 'ptpFulfilled'} dir={sortDir} onClick={() => toggleSort('ptpFulfilled')} />
                        </TableHead>
                        <TableHead className="text-right">
                          <SortBtn label="Collected" active={sortKey === 'collectionAmount'} dir={sortDir} onClick={() => toggleSort('collectionAmount')} />
                        </TableHead>
                        <TableHead className="text-center">
                          <SortBtn label="Success" active={sortKey === 'successRate'} dir={sortDir} onClick={() => toggleSort('successRate')} />
                        </TableHead>
                        <TableHead className="pr-6"></TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {sorted.map((a) => (
                        <TableRow key={a.id} className={cn('cursor-pointer', !a.isActive && 'opacity-60')} onClick={() => setSelected(a)}>
                          <TableCell className="pl-6">
                            <div className="flex items-center gap-2.5">
                              <Avatar className="h-8 w-8">
                                <AvatarFallback className="bg-primary/10 text-primary text-[10px] font-semibold">{a.name.split(' ').map(p => p[0]).join('')}</AvatarFallback>
                              </Avatar>
                              <span className="font-medium">{a.name}</span>
                              {!a.isActive && (
                                <span className="inline-flex items-center rounded-md bg-destructive/15 text-destructive-text px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide">Deactivated</span>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="text-xs">{a.zone ?? '—'}</TableCell>
                          <TableCell className="text-center tabular-nums">{a.tasksCompleted}/{a.tasksAssigned}</TableCell>
                          <TableCell className="text-center tabular-nums">{a.followUps}</TableCell>
                          <TableCell className="text-center tabular-nums">{a.ptpCreated}</TableCell>
                          <TableCell className="text-center tabular-nums text-success-text">{a.ptpFulfilled}</TableCell>
                          <TableCell className="text-right tabular-nums font-medium">{formatPaiseToINR(Number(a.collectionAmount))}</TableCell>
                          <TableCell className="text-center">
                            <span className={cn('inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium',
                              a.successRate >= 90 ? 'bg-success/15 text-success-text' : a.successRate >= 75 ? 'bg-warning/15 text-warning-text' : 'bg-destructive/15 text-destructive-text')}>
                              {a.successRate}%
                            </span>
                          </TableCell>
                          <TableCell className="pr-6 text-right">
                            <Button
                              variant="ghost"
                              size="sm"
                              aria-label={a.isActive ? `Deactivate ${a.name}` : `Reactivate ${a.name}`}
                              title={a.isActive ? 'Deactivate agent' : 'Reactivate agent'}
                              onClick={(e) => { e.stopPropagation(); setConfirmToggle(a) }}
                            >
                              {a.isActive ? <UserX className="h-4 w-4" /> : <UserCheck className="h-4 w-4" />}
                            </Button>
                            <Button variant="ghost" size="sm" aria-label={`View details for ${a.name}`}><ChevronRight className="h-4 w-4" /></Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>

                <StaggerContainer className="md:hidden space-y-3">
                  {sorted.map((a) => (
                    <StaggerItem key={a.id}>
                      <button type="button" onClick={() => setSelected(a)} className="w-full text-left">
                        <Card className="shadow-premium hover:border-primary/40 active:scale-[0.99] transition-all">
                          <CardContent className="p-4">
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <Avatar className="h-9 w-9 flex-shrink-0">
                                  <AvatarFallback className="bg-primary/10 text-primary text-[10px] font-semibold">{a.name.split(' ').map(p => p[0]).join('')}</AvatarFallback>
                                </Avatar>
                                <div className="min-w-0">
                                  <p className="text-sm font-semibold truncate flex items-center gap-2">
                                    {a.name}
                                    {!a.isActive && (
                                      <span className="inline-flex items-center rounded-md bg-destructive/15 text-destructive-text px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide flex-shrink-0">Deactivated</span>
                                    )}
                                  </p>
                                  <p className="text-xs text-muted-foreground truncate">{a.zone ?? '—'}</p>
                                </div>
                              </div>
                              <span className={cn('inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium flex-shrink-0',
                                a.successRate >= 90 ? 'bg-success/15 text-success-text' : a.successRate >= 75 ? 'bg-warning/15 text-warning-text' : 'bg-destructive/15 text-destructive-text')}>
                                {a.successRate}%
                              </span>
                            </div>
                            <div className="grid grid-cols-3 gap-2 mt-3 pt-3 border-t border-border text-center">
                              <div><p className="text-[10px] text-muted-foreground">Tasks</p><p className="text-sm font-semibold">{a.tasksCompleted}/{a.tasksAssigned}</p></div>
                              <div><p className="text-[10px] text-muted-foreground">PTP</p><p className="text-sm font-semibold">{a.ptpFulfilled}/{a.ptpCreated}</p></div>
                              <div><p className="text-[10px] text-muted-foreground">Collected</p><p className="text-sm font-semibold">{formatPaiseToINRShort(Number(a.collectionAmount))}</p></div>
                            </div>
                          </CardContent>
                        </Card>
                      </button>
                    </StaggerItem>
                  ))}
                </StaggerContainer>
              </>
            )}
          </CardContent>
        </Card>
      </FadeIn>

      {/* Detail drawer */}
      <Sheet open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
        <SheetContent className="w-full sm:max-w-md overflow-y-auto">
          {selected && (
            <>
              <SheetHeader>
                <SheetTitle className="flex items-center gap-2">
                  <Avatar className="h-8 w-8">
                    <AvatarFallback className="bg-primary/10 text-primary text-[10px] font-semibold">{selected.name.split(' ').map(p => p[0]).join('')}</AvatarFallback>
                  </Avatar>
                  {selected.name}
                </SheetTitle>
                <SheetDescription>{selected.zone ?? '—'} zone · {selected.tasksCompleted}/{selected.tasksAssigned} tasks completed</SheetDescription>
              </SheetHeader>

              <div className="px-4 pb-4 space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <Stat label="Success Rate" value={`${selected.successRate}%`} tint={selected.successRate >= 90 ? 'text-success-text' : 'text-warning-text'} />
                  <Stat label="Collected" value={formatPaiseToINR(Number(selected.collectionAmount))} tint="text-success-text" />
                  <Stat label="Outstanding Assigned" value={formatPaiseToINR(Number(selected.outstandingAssigned))} tint="text-info-text" />
                  <Stat label="Follow-ups Done" value={String(selected.followUps)} />
                </div>

                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">PTP Performance</p>
                  <div className="rounded-xl border border-border p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 text-sm"><Target className="h-3.5 w-3.5" /> Created</span>
                      <span className="font-medium tabular-nums">{selected.ptpCreated}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 text-sm text-success-text"><CheckCircle2 className="h-3.5 w-3.5" /> Fulfilled</span>
                      <span className="font-medium tabular-nums text-success-text">{selected.ptpFulfilled}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 text-sm text-destructive-text"><XCircle className="h-3.5 w-3.5" /> Broken</span>
                      <span className="font-medium tabular-nums text-destructive-text">{selected.ptpBroken}</span>
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t border-border">
                      <span className="text-sm font-medium">Fulfillment Rate</span>
                      <span className="font-bold tabular-nums text-primary">{Math.round(selected.ptpFulfilled / Math.max(1, selected.ptpCreated) * 100)}%</span>
                    </div>
                  </div>
                </div>

                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">Contact</p>
                  <div className="rounded-xl border border-border p-3 space-y-1 text-sm break-words">
                    <p><span className="text-muted-foreground">Email: </span>{selected.email}</p>
                    <p><span className="text-muted-foreground">Phone: </span>{selected.phone ?? '—'}</p>
                    <p><span className="text-muted-foreground">Code: </span>{selected.employeeCode ?? '—'}</p>
                  </div>
                </div>
              </div>

              <SheetFooter className="flex-col gap-2">
                <Button
                  variant={selected.isActive ? 'destructive' : 'default'}
                  className="w-full min-h-[44px] sm:min-h-9"
                  onClick={() => setConfirmToggle(selected)}
                >
                  {selected.isActive ? <><UserX className="h-4 w-4" /> Deactivate Agent</> : <><UserCheck className="h-4 w-4" /> Reactivate Agent</>}
                </Button>
                {selected.phone ? (
                  <Button asChild className="w-full min-h-[44px] sm:min-h-9">
                    <a href={`tel:${selected.phone.replace(/\s/g, '')}`}>
                      <Phone className="h-4 w-4" /> Call Agent
                    </a>
                  </Button>
                ) : (
                  <Button className="w-full min-h-[44px] sm:min-h-9" disabled>
                    <Phone className="h-4 w-4" /> No phone number on record
                  </Button>
                )}
              </SheetFooter>
            </>
          )}
        </SheetContent>
      </Sheet>
      {/* Deactivate / reactivate confirmation */}
      <Dialog open={!!confirmToggle} onOpenChange={(o) => !o && setConfirmToggle(null)}>
        <DialogContent>
          {confirmToggle && (
            <>
              <DialogHeader>
                <DialogTitle>{confirmToggle.isActive ? 'Deactivate agent?' : 'Reactivate agent?'}</DialogTitle>
                <DialogDescription>
                  {confirmToggle.isActive ? (
                    <>
                      {confirmToggle.name} will no longer be able to sign in, and any live session will be
                      signed out immediately. Their assigned candidates, collections and history stay
                      exactly as they are — nothing is reassigned or deleted. You can reactivate the
                      agent at any time.
                    </>
                  ) : (
                    <>
                      {confirmToggle.name} will be able to sign in again with their existing password.
                    </>
                  )}
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setConfirmToggle(null)} disabled={toggleActiveMutation.isPending} className="min-h-[44px] sm:min-h-9">
                  Cancel
                </Button>
                <Button
                  type="button"
                  variant={confirmToggle.isActive ? 'destructive' : 'default'}
                  disabled={toggleActiveMutation.isPending}
                  onClick={() => toggleActiveMutation.mutate({ id: confirmToggle.id, isActive: !confirmToggle.isActive })}
                  className="min-h-[44px] sm:min-h-9"
                >
                  {toggleActiveMutation.isPending
                    ? 'Updating...'
                    : confirmToggle.isActive ? 'Deactivate' : 'Reactivate'}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="rounded-[24px] border-transparent bg-white dark:bg-card p-5 sm:p-6 shadow-[0_1px_3px_rgba(20,35,28,0.05)]">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold tracking-tight text-[#14231C] dark:text-foreground">Create New Agent</DialogTitle>
            <DialogDescription>Add a new collection agent. They will receive their ID and password.</DialogDescription>
          </DialogHeader>
          <CreateAgentForm
            submitting={createMutation.isPending}
            onSubmit={(data) => createMutation.mutate(data)}
            onClose={() => setCreateOpen(false)}
          />
        </DialogContent>
      </Dialog>
    </div>
  )
}

function CreateAgentForm({ onSubmit, onClose, submitting }: {
  onSubmit: (data: any) => void
  onClose: () => void
  submitting: boolean
}) {
  const [name, setName] = React.useState('')
  const [email, setEmail] = React.useState('')
  const [phone, setPhone] = React.useState('')
  const [employeeCode, setEmployeeCode] = React.useState('')
  const [zone, setZone] = React.useState('')
  const [password, setPassword] = React.useState('')

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    onSubmit({ name, email, phone, employeeCode, zone, password })
  }

  const fieldClass = 'h-12 rounded-xl bg-white dark:bg-background px-3.5 text-sm border-[#E2E5E2] dark:border-border shadow-none focus-visible:border-[#0A3D2C] focus-visible:ring-2 focus-visible:ring-[#0A3D2C]/25 dark:focus-visible:border-primary dark:focus-visible:ring-primary/25'
  const labelClass = 'text-[13px] font-semibold text-[#14231C] dark:text-foreground'
  const sectionHeadingClass = 'text-[11px] font-semibold uppercase tracking-[0.06em] text-[#5F6B64] dark:text-muted-foreground'
  const helperClass = 'text-xs text-[#5F6B64] dark:text-muted-foreground mt-1.5 leading-relaxed'

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <fieldset className="space-y-4">
        <legend className={sectionHeadingClass}>Agent details</legend>
        <div className="space-y-1.5">
          <Label htmlFor="name" className={labelClass}>Full Name <span aria-hidden="true" className="text-destructive-text">*</span></Label>
          <Input id="name" value={name} onChange={(e) => setName(e.target.value)} required className={fieldClass} />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="employeeCode" className={labelClass}>Employee Code <span aria-hidden="true" className="text-destructive-text">*</span></Label>
            <Input id="employeeCode" value={employeeCode} onChange={(e) => setEmployeeCode(e.target.value)} required minLength={2} placeholder="e.g., AGT-001" className={fieldClass} />
            <p className={helperClass}>Unique code for this agent (minimum 2 characters).</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="zone" className={labelClass}>Operating Zone <span aria-hidden="true" className="text-destructive-text">*</span></Label>
            <Input id="zone" value={zone} onChange={(e) => setZone(e.target.value)} required minLength={2} placeholder="e.g., North Mumbai" className={fieldClass} />
          </div>
        </div>
      </fieldset>
      <fieldset className="space-y-4">
        <legend className={sectionHeadingClass}>Contact</legend>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="email" className={labelClass}>Email Address <span aria-hidden="true" className="text-destructive-text">*</span></Label>
            <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required className={fieldClass} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="phone" className={labelClass}>Phone Number <span aria-hidden="true" className="text-destructive-text">*</span></Label>
            <Input id="phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} required placeholder="e.g., 9876543210" className={fieldClass} />
          </div>
        </div>
      </fieldset>
      <fieldset className="space-y-4">
        <legend className={sectionHeadingClass}>Login access</legend>
        <div className="space-y-1.5">
          <Label htmlFor="password" className={labelClass}>Temporary Password <span aria-hidden="true" className="text-destructive-text">*</span></Label>
          <Input id="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={10} className={fieldClass} />
          <p className={helperClass}>Minimum 10 characters. Share it with the agent securely — they should change it after first login.</p>
        </div>
      </fieldset>
      <DialogFooter className="gap-2 sm:gap-2">
        <Button type="button" variant="outline" onClick={onClose} disabled={submitting} className="rounded-full min-h-[44px] sm:min-h-10 px-5">Cancel</Button>
        <Button type="submit" disabled={submitting} className="rounded-full min-h-[44px] sm:min-h-10 px-5 bg-[#0A3D2C] text-[#FAF7F0] hover:bg-[#0A3D2C]/90 dark:bg-primary dark:text-primary-foreground">{submitting ? 'Creating...' : 'Create Agent'}</Button>
      </DialogFooter>
    </form>
  )
}

function SortBtn({ label, active, dir, onClick }: { label: string; active: boolean; dir: 'asc' | 'desc'; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Sort by ${label}`}
      className={cn('inline-flex items-center gap-1 hover:text-foreground transition-colors', active ? 'text-primary' : 'text-muted-foreground')}
    >
      {label}
      <ArrowUpDown className={cn('h-3 w-3', active && 'text-primary')} />
      {active && <span className="text-[10px]">{dir === 'asc' ? '↑' : '↓'}</span>}
    </button>
  )
}

function Stat({ label, value, tint }: { label: string; value: string; tint?: string }) {
  return (
    <div className="rounded-xl border border-border p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={cn('text-base font-bold tabular-nums mt-1', tint)}>{value}</p>
    </div>
  )
}

