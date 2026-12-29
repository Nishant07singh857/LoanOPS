import type { Metadata } from 'next'

// The signup page is a client component, which cannot export
// metadata, so this server layout carries its title/description/
// canonical. It renders children unchanged.
const PAGE_TITLE = 'Create your account · LoanOps'
const PAGE_DESCRIPTION =
  'Create a LoanOps borrower account to track your loan, installments and receipts.'

export const metadata: Metadata = {
  title: { absolute: PAGE_TITLE },
  description: PAGE_DESCRIPTION,
  alternates: { canonical: '/signup' },
  openGraph: {
    title: PAGE_TITLE,
    description: PAGE_DESCRIPTION,
    url: '/signup',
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

export default function SignupLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>
}
