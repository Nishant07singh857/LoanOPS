import type { Metadata } from 'next'
import { COMPLIANCE_CONFIG } from '@/lib/compliance-config'

// The KFS page is a client component, which cannot export metadata, so
// this server layout carries the title its sibling compliance pages
// (privacy, terms, grievance, fair-practices) declare for themselves.
// `absolute` keeps the rendered title identical to that house style.
const PAGE_TITLE = `Key Facts Statement (KFS) | ${COMPLIANCE_CONFIG.companyName}`
const PAGE_DESCRIPTION =
  'Key Fact Statement format and APR calculation guide for loans managed on LoanOps.'

export const metadata: Metadata = {
  title: { absolute: PAGE_TITLE },
  description: PAGE_DESCRIPTION,
  alternates: { canonical: '/kfs' },
  openGraph: {
    title: PAGE_TITLE,
    description: PAGE_DESCRIPTION,
    url: '/kfs',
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

export default function KfsLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>
}
