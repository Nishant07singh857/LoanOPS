'use client'

import * as React from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  LifeBuoy, MessageCircle, Plus, Send, Clock,
  HelpCircle, UserCog, ShieldCheck,
} from 'lucide-react'
import { SectionHeading } from '@/components/ui/section-heading'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { StatusBadge, formatStatus } from '@/components/ui/status-badge'
import { FadeIn, StaggerContainer, StaggerItem, EmptyState } from '@/components/ui/motion'
import { QueryError } from '@/components/ui/query-error'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Select, SelectTrigger, SelectValue, SelectContent, SelectItem,
} from '@/components/ui/select'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog'
import {
  Accordion, AccordionItem, AccordionTrigger, AccordionContent,
} from '@/components/ui/accordion'
import { toast } from 'sonner'
import { api } from '@/lib/api-client'
import { TicketThread, type ThreadMessage } from '@/components/support/ticket-thread'
import { supportStatusBorrowerLabel } from '@/lib/support'
import { openWhatsApp, buildWhatsAppMessage, WHATSAPP_TEMPLATES } from '@/lib/whatsapp'
import { useSession } from '@/lib/session'
import { pluralize } from '@/lib/money'

const CATEGORIES = ['Repayment', 'Receipt', 'KYC', 'Agreement', 'Disbursement', 'Other']

const FAQS = [
  {
    q: 'How do I pay my next installment?',
    a: 'Your assigned agent collects your installment in cash and issues you a receipt at the time of collection. To arrange a pickup, message your agent on WhatsApp or raise a support request below and your agent will visit you.',
  },
  {
    q: 'Can I extend my due date?',
    a: 'Yes — you can request an extension by raising a support ticket with the "Repayment" category. Your agent will review it and respond as soon as possible on working days. Extensions are granted case-by-case.',
  },
  {
    q: 'How do I download a payment receipt?',
    a: 'Visit the Receipts page, find the payment you want, and view, download, or share it from there.',
  },
  {
    q: 'Is my data safe?',
    a: 'Your personal data is stored encrypted and is never shared with third parties without your consent.',
  },
  {
    q: 'How is interest calculated?',
    a: 'Interest is charged using the flat method — the rate is applied on the principal for the full tenure, then divided equally across all installments. You can view the full breakdown on your Loan page.',
  },
  {
    q: 'What happens if I miss a payment?',
    a: 'A reminder is sent on the due date. If unpaid within 3 days, late charges may apply as per your agreement. Reach out to your agent via WhatsApp to discuss a payment plan.',
  },
]

interface Ticket {
  id: string
  ticketNumber: string
  category: string
  subject: string
  description?: string
  status: 'OPEN' | 'IN_REVIEW' | 'RESOLVED' | 'CLOSED'
  resolution?: string | null
  createdAt: string
}

interface TicketDetail extends Ticket {
  description: string
  messages: ThreadMessage[]
}

function fmtTimestamp(d: string) {
  const date = new Date(d)
  const now = new Date()
  const diff = (now.getTime() - date.getTime()) / 1000
  if (diff < 60) return 'just now'
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`
  if (diff < 604800) return `${Math.floor(diff / 86400)}d ago`
  return date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })
}

export default function SupportPage() {
  const queryClient = useQueryClient()
  const { user } = useSession()
  const candidateName = user?.name || 'Candidate'
  const [newOpen, setNewOpen] = React.useState(false)
  const [activeId, setActiveId] = React.useState<string | null>(null)

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['candidate-support'],
    queryFn: () => api.get<{ items: Ticket[] }>('/api/candidate/support'),
  })
  const tickets = data?.items ?? []
  const activeTicket = tickets.find((t) => t.id === activeId) ?? null

  const { data: thread, isLoading: threadLoading, isError: threadError, refetch: refetchThread } = useQuery({
    queryKey: ['candidate-support-thread', activeId],
    queryFn: () => api.get<TicketDetail>(`/api/candidate/support/${activeId}`),
    enabled: !!activeId,
  })

  const replyMutation = useMutation({
    mutationFn: (body: string) => api.post(`/api/candidate/support/${activeId}/reply`, { body }),
    onSuccess: () => {
      toast.success('Reply sent')
      queryClient.invalidateQueries({ queryKey: ['candidate-support-thread', activeId] })
      queryClient.invalidateQueries({ queryKey: ['candidate-support'] })
    },
    onError: (e: Error) => toast.error('Reply not sent', { description: e.message }),
  })

  const { data: loanData, isError: loanError, refetch: refetchLoan } = useQuery({
    queryKey: ['candidate-loan'],
    queryFn: () => api.get<{ loanNumber?: string; assignedAgent?: { name?: string; phone?: string | null } | null }>('/api/candidate/loan'),
    retry: false,
  })
  const assignedAgent = loanData?.assignedAgent ?? null

  const onWhatsAppAgent = () => {
    if (!assignedAgent?.phone) {
      toast.error('No agent assigned yet', { description: 'Please raise a support ticket below and the lender will assign an agent.' })
      return
    }
    const msg = buildWhatsAppMessage(WHATSAPP_TEMPLATES.CANDIDATE_TO_AGENT, {
      candidateName,
      loanNumber: loanData?.loanNumber ?? '',
      orgName: user?.organizationName,
    })
    openWhatsApp(assignedAgent.phone, msg)
    toast.success('WhatsApp draft opened', { description: 'Message your assigned agent in WhatsApp.' })
  }

  return (
    <div className="space-y-6">
      <SectionHeading
        title="Support"
        description="Message your agent on WhatsApp, raise a ticket, or read the FAQs."
        icon={<LifeBuoy className="h-5 w-5" />}
        action={
          <Button size="sm" onClick={() => setNewOpen(true)}>
            <Plus className="h-4 w-4" /> New Request
          </Button>
        }
      />

      <StaggerContainer className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4">
        <StaggerItem>
          <Card className="shadow-premium border-primary/20 bg-primary/5">
            <CardContent className="p-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="h-12 w-12 rounded-xl bg-primary/15 text-primary flex items-center justify-center flex-shrink-0">
                    <MessageCircle className="h-6 w-6" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold">WhatsApp Your Agent</p>
                    {loanError ? (
                      <p className="text-xs text-destructive-text mt-0.5">Could not load your assigned agent. <button type="button" className="underline font-medium" onClick={() => refetchLoan()}>Retry</button></p>
                    ) : assignedAgent?.phone ? (
                      <p className="text-xs text-muted-foreground mt-0.5">{assignedAgent.name ?? 'Assigned Agent'} · {assignedAgent.phone}</p>
                    ) : (
                      <p className="text-xs text-muted-foreground mt-0.5">No agent assigned yet — please raise a ticket below.</p>
                    )}
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  className="w-full sm:w-auto"
                  onClick={onWhatsAppAgent}
                  disabled={!assignedAgent?.phone}
                >
                  <MessageCircle className="h-3.5 w-3.5" /> Message
                </Button>
              </div>
            </CardContent>
          </Card>
        </StaggerItem>
        <StaggerItem>
          <Card className="shadow-premium">
            <CardContent className="p-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="h-12 w-12 rounded-xl bg-gradient-gold text-slate-950 flex items-center justify-center flex-shrink-0 shadow-gold">
                    <UserCog className="h-6 w-6" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold">Escalate to the Lender</p>
                    <p className="text-xs text-muted-foreground mt-0.5">Raise a support ticket — the lender team responds here.</p>
                    <p className="text-[11px] text-warning-text font-medium mt-0.5">For escalations only</p>
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="gold"
                  className="w-full sm:w-auto"
                  onClick={() => setNewOpen(true)}
                >
                  <LifeBuoy className="h-3.5 w-3.5" /> Raise Ticket
                </Button>
              </div>
            </CardContent>
          </Card>
        </StaggerItem>
      </StaggerContainer>

      <FadeIn>
        <Card className="shadow-premium">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="h-9 w-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                  <LifeBuoy className="h-5 w-5" />
                </div>
                <div>
                  <CardTitle className="text-base">My Support Requests</CardTitle>
                  <CardDescription className="text-xs">{pluralize(tickets.length, 'ticket')} · {tickets.filter((t) => t.status === 'OPEN' || t.status === 'IN_REVIEW').length} active</CardDescription>
                </div>
              </div>
              <Button variant="ghost" size="sm" onClick={() => setNewOpen(true)}>
                <Plus className="h-3.5 w-3.5" /> New
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <div className="space-y-3">
                {Array.from({ length: 2 }).map((_, i) => <Skeleton key={i} className="h-24 w-full" />)}
              </div>
            ) : isError ? (
              <QueryError title="Could not load support requests" onRetry={() => refetch()} />
            ) : tickets.length === 0 ? (
              <EmptyState icon={<LifeBuoy className="h-6 w-6" />} title="No support requests" description="Raise a ticket and our team will respond as soon as possible on working days." />
            ) : (
              <StaggerContainer className="space-y-3">
                {tickets.map((t) => (
                  <StaggerItem key={t.id}>
                    <div className="rounded-xl border border-border bg-card p-4 hover:border-primary/40 hover:shadow-premium transition-all">
                      <div className="flex items-start justify-between gap-2 flex-wrap">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="font-mono text-xs text-primary font-semibold">{t.ticketNumber}</p>
                            <span className="inline-flex items-center rounded-md bg-muted px-2 py-0.5 text-[10px] font-medium">{t.category}</span>
                          </div>
                          <p className="text-sm font-medium mt-1.5">{t.subject}</p>
                          <p className="text-[11px] text-muted-foreground mt-1 inline-flex items-center gap-1">
                            <Clock className="h-3 w-3" /> {fmtTimestamp(t.createdAt)}
                          </p>
                        </div>
                        <StatusBadge variant={t.status}>{formatStatus(t.status)}</StatusBadge>
                      </div>
                      {t.resolution && (
                        <p className="text-xs text-muted-foreground mt-3 pt-3 border-t border-border">
                          <span className="font-semibold text-foreground">Resolution: </span>{t.resolution}
                        </p>
                      )}
                      <p className="text-[11px] text-muted-foreground mt-2">{supportStatusBorrowerLabel(t.status)}</p>
                      <Button
                        variant="outline"
                        size="sm"
                        className="mt-3 h-9"
                        onClick={() => setActiveId(t.id)}
                      >
                        <MessageCircle className="h-3.5 w-3.5" /> View conversation &amp; reply
                      </Button>
                    </div>
                  </StaggerItem>
                ))}
              </StaggerContainer>
            )}
          </CardContent>
        </Card>
      </FadeIn>

      <FadeIn>
        <Card className="shadow-premium">
          <CardHeader className="pb-3">
            <div className="flex items-center gap-2.5">
              <div className="h-9 w-9 rounded-xl bg-info/15 text-info-text flex items-center justify-center">
                <HelpCircle className="h-5 w-5" />
              </div>
              <div>
                <CardTitle className="text-base">Frequently Asked Questions</CardTitle>
                <CardDescription className="text-xs">Quick answers to common queries</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <Accordion type="single" collapsible>
              {FAQS.map((f, i) => (
                <AccordionItem key={i} value={`faq-${i}`}>
                  <AccordionTrigger className="text-sm font-medium hover:no-underline">
                    {f.q}
                  </AccordionTrigger>
                  <AccordionContent className="text-sm text-muted-foreground leading-relaxed">
                    {f.a}
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </CardContent>
        </Card>
      </FadeIn>

      <FadeIn>
        <div className="rounded-xl bg-success/5 border border-success/15 p-4 flex items-start gap-3">
          <ShieldCheck className="h-5 w-5 text-success-text flex-shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-medium text-success-text">Our promise</p>
            <p className="text-xs text-muted-foreground mt-1">Our team responds to every support ticket and WhatsApp message as soon as possible during business hours (9 AM - 8 PM IST).</p>
          </div>
        </div>
      </FadeIn>

      <NewTicketDialog open={newOpen} onOpenChange={setNewOpen} onCreated={() => {
        queryClient.invalidateQueries({ queryKey: ['candidate-support'] })
      }} />

      {/* Conversation thread dialog */}
      <Dialog open={!!activeId} onOpenChange={(o) => !o && setActiveId(null)}>
        <DialogContent className="max-w-[95vw] sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 flex-wrap">
              <span>{activeTicket?.ticketNumber}</span>
              {activeTicket && <StatusBadge variant={activeTicket.status}>{formatStatus(activeTicket.status)}</StatusBadge>}
            </DialogTitle>
            <DialogDescription>
              {activeTicket ? `${activeTicket.subject} · ${supportStatusBorrowerLabel(activeTicket.status)}` : ''}
            </DialogDescription>
          </DialogHeader>
          {threadLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-20 w-full" />
              <Skeleton className="h-20 w-full" />
            </div>
          ) : threadError || !thread ? (
            <QueryError title="Could not load this conversation" onRetry={() => refetchThread()} />
          ) : (
            <TicketThread
              openingBody={thread.description}
              openingAt={thread.createdAt}
              openingAuthorLabel="You"
              messages={thread.messages}
              status={thread.status}
              resolution={thread.resolution}
              viewerIsBorrower
              replyPending={replyMutation.isPending}
              onReply={(body) => replyMutation.mutate(body)}
            />
          )}
          <DialogFooter>
            <Button variant="outline" className="h-11" onClick={() => setActiveId(null)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function NewTicketDialog({ open, onOpenChange, onCreated }: {
  open: boolean
  onOpenChange: (v: boolean) => void
  onCreated: () => void
}) {
  const [category, setCategory] = React.useState('Repayment')
  const [subject, setSubject] = React.useState('')
  const [description, setDescription] = React.useState('')

  const mutation = useMutation({
    mutationFn: () => api.post<{ id: string; ticketNumber: string }>('/api/candidate/support', {
      category,
      subject,
      description,
    }),
    onSuccess: (res) => {
      toast.success('Support request created', { description: `${res.ticketNumber} · ${category}` })
      onCreated()
      setCategory('Repayment'); setSubject(''); setDescription('')
      onOpenChange(false)
    },
    onError: (e: Error) => toast.error('Failed to create ticket', { description: e.message }),
  })

  const submit = () => {
    if (!subject.trim()) { toast.error('Add a subject first'); return }
    if (!description.trim()) { toast.error('Add a description so we can help you better'); return }
    mutation.mutate()
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Create Support Request</DialogTitle>
          <DialogDescription>Tell us what you need — we'll get back to you as soon as possible.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="field-category">Category</Label>
            <Select value={category} onValueChange={setCategory}>
              <SelectTrigger id="field-category" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                {CATEGORIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="field-subject">Subject</Label>
            <Input id="field-subject" placeholder="Brief one-line summary" value={subject} onChange={(e) => setSubject(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="field-description">Description</Label>
            <Textarea id="field-description" placeholder="Describe your issue in detail..." value={description} onChange={(e) => setDescription(e.target.value)} className="min-h-[110px]" />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={submit} disabled={mutation.isPending}><Send className="h-4 w-4" /> Submit Request</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
