import type { Metadata } from 'next'

// Per-user token flow: never indexable. The page below is a client
// component, so this server layout carries the robots directive and
// renders children unchanged.
export const metadata: Metadata = {
  robots: { index: false, follow: false },
}

export default function ResetPasswordLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>
}
