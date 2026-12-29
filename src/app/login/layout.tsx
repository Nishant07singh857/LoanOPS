import type { Metadata } from 'next'

// The login page is a client component, which cannot export metadata,
// so this server layout carries its title/description/canonical. It
// renders children unchanged — login behaviour is untouched.
const PAGE_TITLE = 'Log in · LoanOps'
const PAGE_DESCRIPTION =
  'Log in to LoanOps — one sign-in for owners, agents and borrowers.'

export const metadata: Metadata = {
  title: { absolute: PAGE_TITLE },
  description: PAGE_DESCRIPTION,
  alternates: { canonical: '/login' },
  openGraph: {
    title: PAGE_TITLE,
    description: PAGE_DESCRIPTION,
    url: '/login',
    type: 'website',
    locale: 'en_IN',
    siteName: 'LoanOps',
  },
  twitter: {
    card: 'summary_large_image',
    title: PAGE_TITLE,
    description: PAGE_DESCRIPTION,
  },
}

export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>
}
