import type { ReactNode } from 'react'

import { SectionShell } from '@/components/layouts/SectionShell/SectionShell'

export default function CityLayout({ children }: { children: ReactNode }) {
  return <SectionShell current="cities">{children}</SectionShell>
}
