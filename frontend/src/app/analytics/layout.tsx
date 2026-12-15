import type { ReactNode } from 'react'

import { SectionShell } from '@/components/layouts/SectionShell/SectionShell'

export default function AnalyticsLayout({ children }: { children: ReactNode }) {
  return <SectionShell current="analytics">{children}</SectionShell>
}
