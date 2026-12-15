import type { ReactNode } from 'react'

import { SectionShell } from '@/components/layouts/SectionShell/SectionShell'

export default function ArtistsLayout({ children }: { children: ReactNode }) {
  return <SectionShell current="artists">{children}</SectionShell>
}
