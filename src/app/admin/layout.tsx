import type { Metadata } from 'next'
import { Inter } from 'next/font/google'
import AdminShell from './admin-shell'
import { requireSectionRole } from '@/lib/server/section-guard'

// Inter is loaded for the admin (owner) section only — the halo-style
// redesign of the owner console uses it, while /agent, /portal and the
// marketing/auth pages keep their existing typefaces. The className is
// applied to a wrapper around the admin shell so the font never leaks
// into other sections.
const inter = Inter({ subsets: ['latin'], display: 'swap' })

// The owner console is an authenticated internal area: keep it out of
// search indexes. The interactive shell itself is a client component
// (admin-shell.tsx), which cannot export metadata, so this server
// layout carries it and renders the shell unchanged.
//
// The layout also gates the section server-side (A-to-Z QA, D2): only
// an OWNER session ever receives the shell markup — other roles are
// redirected to their own section, and sessionless requests to /login,
// before any chrome is rendered.
export const metadata: Metadata = {
  robots: { index: false, follow: false },
}

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireSectionRole('OWNER')
  return (
    <div className={inter.className}>
      <AdminShell>{children}</AdminShell>
    </div>
  )
}
