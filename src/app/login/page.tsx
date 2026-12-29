'use client'

import * as React from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { Fraunces, IBM_Plex_Sans } from 'next/font/google'
import { ShieldCheck, ArrowRight, Eye, EyeOff, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { SessionProvider, useSession, type Role } from '@/lib/session'
import { LegalFooter } from '@/components/legal/legal-footer'

// Login page — redesigned 2026-12-02 on the owner's word: the same
// company-grade treatment the homepage got in PR #43. The split
// layout stays, but the legacy bg-gradient-fintech brand panel and
// the floating shadow card are gone: the brand side is now a solid
// deep-green panel (#0A3D2C) with the homepage's wordmark (emerald
// square + LoanOps), a Fraunces headline and the four product facts
// set as a hairline-ruled editorial table; the form side sits
// directly on warm ivory (#FAF7F0) in ink (#14231C), Fraunces for
// the heading, IBM Plex Sans for everything else — the homepage's
// type system, applied inside this page's wrapper just as the
// homepage applies it inside its own.
//
// Nothing functional moved: this is still the ONE universal login —
// a single identifier field (email OR mobile) + password, the same
// endpoints and payloads (/api/auth/login, /api/auth/candidate-
// login), the same error strings, the same role-based redirects
// and ?next=/?redirect=/?expired= handling, the same forgot-
// password, signup and back-to-home links. Only the presentation
// changed.
//
// Contrast (WCAG, same figures the homepage documents): on ivory,
// ink 15.25:1, ink/70 5.83:1, ink/65 ~5.4:1, emerald #047857 links
// 5.13:1, input placeholder ink/55 ~5.0:1 on white. On the green
// panel, ivory 11.43:1, ivory/75 7.16:1, ivory/65 5.77:1. Every
// text clears 4.5:1. Fields are 48px, the submit button 48px, the
// password toggle a 48px target, and the footer links carry 44px
// touch rows — at 360px nothing overflows: the panel is hidden
// below lg and the form column is a single max-w-md stack.
//
// Mobile background (2026-12-02, owner-selected "Option D" from
// research-based mockups): below lg the page itself becomes the
// homepage hero's surface — solid deep green #0A3D2C carrying the
// hero's soft top light (the same radial ivory light the hero
// paints over its green) — with the ivory wordmark and the
// homepage's headline on the green, and the form set into a solid
// ivory panel (hairline border, 24px radius, the homepage card's
// deep soft shadow). The LegalFooter stays on the green below the
// panel, its theme greys overridden to ivory/75 and ivory/65
// (7.16:1 / 5.77:1) for the mobile range only. Desktop (lg+) is
// untouched: every mobile treatment is max-lg / lg:hidden scoped.

const fraunces = Fraunces({
  subsets: ['latin'],
  weight: ['500', '600'],
  style: ['normal', 'italic'],
  variable: '--font-fraunces',
  display: 'swap',
})

const plexSans = IBM_Plex_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-plex-sans',
  display: 'swap',
})

const SERIF = '[font-family:var(--font-fraunces),Georgia,serif]'
const HOVER = 'transition-colors duration-[160ms] ease-[cubic-bezier(0.3,0,0.2,1)]'

const FACTS: Array<[string, string]> = [
  ['Sessions', 'Signed, HTTP-only cookies'],
  ['Access control', 'Checked on the server'],
  ['Amounts in paise', 'No rounding to floats'],
  ['Audit log', 'Sign-ins and changes recorded'],
]

function Wordmark({ tone }: { tone: 'ivory' | 'ink' }) {
  const name = tone === 'ivory' ? 'text-white' : 'text-[#14231C]'
  const sub = tone === 'ivory' ? 'text-[#FAF7F0]/65' : 'text-[#14231C]/65'
  return (
    <div className="flex items-center gap-3">
      <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-[3px] bg-[#34D399]" />
      <div>
        <p className={`text-[17px] font-semibold leading-none tracking-[-0.01em] ${name}`}>LoanOps</p>
        <p className={`mt-1 text-[11px] uppercase leading-none tracking-[0.14em] ${sub}`}>Loan Operations</p>
      </div>
    </div>
  )
}

function LoginInner() {
  const router = useRouter()
  const params = useSearchParams()
  const roleParam = params.get('role') as Role | null
  const requestedRole: Role =
    roleParam === 'AGENT' || roleParam === 'CANDIDATE' || roleParam === 'OWNER' ? roleParam : 'OWNER'
  const defaultRedirect =
    requestedRole === 'CANDIDATE' ? '/portal' : requestedRole === 'AGENT' ? '/agent' : '/admin'
  const explicitRedirect = params.get('redirect')
  // ?next= deep link (e.g. from EnsureRole) — internal paths only; a value
  // starting with '//' would be a protocol-relative external URL, reject it.
  const nextParam = params.get('next')
  const nextRedirect =
    nextParam && nextParam.startsWith('/') && !nextParam.startsWith('//') ? nextParam : null
  const redirect = nextRedirect || explicitRedirect || defaultRedirect
  const { user, loading, login, loginCandidate } = useSession()
  // Set by the API client's central session handling when a panel call
  // fails with an expired/changed session — explains why the user is here
  // instead of leaving them at a bare login form.
  const sessionExpired = params.get('expired') === '1'

  const [identifier, setIdentifier] = React.useState('')
  const [password, setPassword] = React.useState('')
  const [showPass, setShowPass] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  // Redirect already-authenticated users away from /login.
  // A valid ?next= deep link wins over the role home; EnsureRole on the
  // target page still enforces that the user's role may view it.
  React.useEffect(() => {
    if (loading) return
    if (user) {
      const userHome = user.role === 'OWNER' ? '/admin' : user.role === 'AGENT' ? '/agent' : '/portal'
      const isCompatibleRedirect =
        explicitRedirect &&
        ((user.role === 'OWNER' && explicitRedirect.startsWith('/admin')) ||
          (user.role === 'AGENT' && explicitRedirect.startsWith('/agent')) ||
          (user.role === 'CANDIDATE' && explicitRedirect.startsWith('/portal')))
      const target = nextRedirect
        ? nextRedirect
        : isCompatibleRedirect
          ? explicitRedirect
          : user.role === requestedRole
            ? redirect
            : userHome
      router.replace(target)
    }
  }, [user, loading, redirect, explicitRedirect, nextRedirect, requestedRole, router])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    const idStr = identifier.trim()

    if (!idStr || !password) {
      setError('Please enter your email or mobile number and password')
      return
    }

    setBusy(true)
    try {
      let r
      const digitsOnly = idStr.replace(/\D/g, '')
      if (/^\d+$/.test(idStr) || (!idStr.includes('@') && digitsOnly.length >= 10)) {
        const cleanMobile = digitsOnly.replace(/^91(\d{10})$/, '$1')
        r = await loginCandidate(cleanMobile, password)
      } else {
        r = await login(idStr, password)
      }
      if (!r.ok) {
        setError(r.error || 'Login failed')
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className={`${fraunces.variable} ${plexSans.variable} relative flex min-h-screen bg-[#0A3D2C] text-[#14231C] [font-family:var(--font-plex-sans),sans-serif] lg:bg-[#FAF7F0]`}
    >
      <style>{`
        @media (prefers-reduced-motion: no-preference) {
          .login-rise { animation: login-rise 0.45s cubic-bezier(0,0,0.2,1) both; }
          @keyframes login-rise {
            from { opacity: 0; transform: translateY(8px); }
            to { opacity: 1; transform: none; }
          }
        }
      `}</style>

      {/* Mobile hero light — the homepage hero's soft top light over
          its green, painted over this page's mobile green only;
          desktop keeps the plain ivory ground. Decorative. */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-[radial-gradient(ellipse_80%_55%_at_50%_-5%,rgba(250,247,240,0.08),transparent_65%)] lg:hidden"
      />

      {/* Left panel (brand) — solid deep green, no gradient, no glass */}
      <aside className="relative hidden overflow-hidden bg-[#0A3D2C] lg:flex lg:w-[46%] xl:w-1/2">
        <div className="relative flex w-full flex-col justify-between p-12 xl:p-16">
          <Wordmark tone="ivory" />

          <div className="max-w-md">
            <h2 className={`${SERIF} text-4xl font-medium leading-[1.15] text-[#FAF7F0] xl:text-[44px] xl:leading-[1.12]`}>
              Loan operations, from application to closure.
            </h2>
            <p className="mt-4 text-base leading-relaxed text-[#FAF7F0]/75">
              Applications, KYC, agreements, disbursement, repayments, collections, ledger and reconciliation — for owners, agents and borrowers.
            </p>
            <div className="mt-10 border-y border-white/15">
              {FACTS.map(([t, d], i) => (
                <div
                  key={t}
                  className={`flex items-baseline justify-between gap-8 py-4 ${i > 0 ? 'border-t border-white/15' : ''}`}
                >
                  <p className="text-sm font-semibold text-[#FAF7F0]">{t}</p>
                  <p className="text-right text-sm text-[#FAF7F0]/75">{d}</p>
                </div>
              ))}
            </div>
          </div>

          <p className="flex items-center gap-2 text-[13px] text-[#FAF7F0]/65">
            <ShieldCheck className="h-4 w-4 shrink-0" />
            <span>Every sign-in and change is recorded in the audit log.</span>
          </p>
        </div>
      </aside>

      {/* Right panel (form) — directly on ivory on desktop; on mobile
          it sits in a solid ivory panel on the full deep-green page */}
      <main className="relative flex flex-1 items-center justify-center px-4 py-10 sm:px-8">
        <div className="login-rise w-full max-w-md">
          {/* Mobile hero block — ivory wordmark and the homepage's
              headline on the green, above the ivory form panel */}
          <div className="mb-6 lg:hidden">
            <Wordmark tone="ivory" />
            <h2 className={`${SERIF} mt-6 text-[28px] font-medium leading-[1.18] text-[#FAF7F0]`}>
              Run your entire lending business in one calm platform.
            </h2>
          </div>

          <div className="max-lg:rounded-[24px] max-lg:border max-lg:border-[#14231C]/10 max-lg:bg-[#FAF7F0] max-lg:p-6 max-lg:shadow-[0_40px_90px_-30px_rgba(0,0,0,0.45)]">
          <h1 className={`${SERIF} text-[32px] font-medium leading-tight tracking-[-0.01em]`}>Sign in</h1>
          <p className="mt-2 text-[15px] leading-relaxed text-[#14231C]/70">Enter your email or mobile number to continue.</p>

          {sessionExpired && !user && (
            <div
              role="status"
              className="mt-6 rounded-lg border border-[#047857]/30 bg-[#047857]/[0.08] px-3.5 py-2.5 text-sm text-[#14231C]"
            >
              Session expired — please sign in again.
            </div>
          )}
          <form onSubmit={submit} className="mt-6 space-y-5" aria-describedby={error ? 'login-error' : undefined} noValidate>
            <div className="space-y-2">
              <Label htmlFor="identifier" className="text-sm font-medium text-[#14231C]">
                Email or Mobile Number
              </Label>
              <Input
                id="identifier"
                type="text"
                inputMode="email"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="name@example.com or 9820277789"
                autoComplete="username"
                required
                aria-invalid={error ? 'true' : undefined}
                aria-describedby={error ? 'login-error' : undefined}
                className="h-12 min-h-[48px] rounded-lg border-[#14231C]/25 bg-white px-3.5 text-base text-[#14231C] shadow-none placeholder:text-[#14231C]/55 focus-visible:border-[#0A3D2C] focus-visible:ring-[#0A3D2C]/25"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="password" className="text-sm font-medium text-[#14231C]">
                Password
              </Label>
              <div className="relative">
                <Input
                  id="password"
                  type={showPass ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  autoComplete="current-password"
                  required
                  minLength={6}
                  aria-invalid={error ? 'true' : undefined}
                  aria-describedby={error ? 'login-error' : undefined}
                  className="h-12 min-h-[48px] rounded-lg border-[#14231C]/25 bg-white px-3.5 pr-12 text-base text-[#14231C] shadow-none placeholder:text-[#14231C]/55 focus-visible:border-[#0A3D2C] focus-visible:ring-[#0A3D2C]/25"
                />
                <button
                  type="button"
                  onClick={() => setShowPass(!showPass)}
                  aria-label={showPass ? 'Hide secret characters' : 'Show secret characters'}
                  className={`absolute right-0 top-0 flex h-full w-12 items-center justify-center rounded-r-lg text-[#14231C]/55 ${HOVER} hover:text-[#14231C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0A3D2C]`}
                >
                  {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div
                id="login-error"
                role="alert"
                className="rounded-lg border border-destructive/25 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive-text"
              >
                {error}
              </div>
            )}

            <Button
              type="submit"
              disabled={busy}
              className={`h-12 min-h-[48px] w-full rounded-full bg-[#0A3D2C] text-base font-semibold text-[#FAF7F0] shadow-none ${HOVER} hover:bg-[#07271C] focus-visible:ring-[#0A3D2C] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FAF7F0]`}
            >
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <>
                  Sign in
                  <ArrowRight className="ml-2 h-4 w-4" />
                </>
              )}
            </Button>
          </form>

          <div className="mt-7 space-y-1 border-t border-[#14231C]/10 pt-4 text-center">
            <p className="text-[13px] text-[#14231C]/70">
              <Link
                href="/forgot-password"
                className={`inline-flex min-h-[44px] items-center rounded-sm px-1 font-medium text-[#047857] underline-offset-4 ${HOVER} hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0A3D2C]`}
              >
                Forgot password?
              </Link>
            </p>
            <p className="text-[13px] text-[#14231C]/70">
              New candidate?{' '}
              <Link
                href="/signup"
                className={`inline-flex min-h-[44px] items-center rounded-sm px-1 font-medium text-[#047857] underline-offset-4 ${HOVER} hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0A3D2C]`}
              >
                Create an account
              </Link>
            </p>
            <p className="text-[13px] text-[#14231C]/70">
              <Link
                href="/"
                className={`inline-flex min-h-[44px] items-center rounded-sm px-1 underline underline-offset-4 ${HOVER} hover:text-[#14231C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0A3D2C]`}
              >
                &larr; Back to home
              </Link>
            </p>
          </div>
          </div>

          {/* On mobile the footer sits on the green below the panel:
              its theme greys are overridden to ivory (7.16:1 / 5.77:1)
              for the mobile range only; desktop keeps the defaults. */}
          <div className="max-lg:[&_a]:text-[#FAF7F0]/75 max-lg:[&_a:hover]:text-white max-lg:[&_footer]:border-white/20 max-lg:[&_footer]:text-[#FAF7F0]/75 max-lg:[&_p]:text-[#FAF7F0]/65">
            <LegalFooter compact className="mt-6" />
          </div>
        </div>
      </main>
    </div>
  )
}

export default function LoginPage() {
  return (
    <SessionProvider>
      <React.Suspense fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#0A3D2C] lg:bg-[#FAF7F0]">
          <Loader2 className="h-6 w-6 animate-spin text-[#FAF7F0]/70 lg:text-[#14231C]/55" />
        </div>
      }>
        <LoginInner />
      </React.Suspense>
    </SessionProvider>
  )
}
