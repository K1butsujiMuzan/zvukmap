'use client'

import { useEffect, useRef } from 'react'

import styles from './Auth.module.scss'

export function AuthBackground() {
  const background = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const element = background.current
    if (!element) return

    const supportsMotion = window.matchMedia(
      '(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)'
    )
    let frame = 0
    let x = 0
    let y = 0

    function updatePointer(event: PointerEvent) {
      if (!element || !supportsMotion.matches || event.pointerType !== 'mouse')
        return

      x = event.clientX
      y = event.clientY
      if (frame) return

      frame = requestAnimationFrame(() => {
        frame = 0
        element.style.setProperty('--pointer-x', `${x}px`)
        element.style.setProperty('--pointer-y', `${y}px`)
        element.style.setProperty(
          '--drift-x',
          `${(x / window.innerWidth - 0.5) * 34}px`
        )
        element.style.setProperty(
          '--drift-y',
          `${(y / window.innerHeight - 0.5) * 34}px`
        )
        element.style.setProperty('--spotlight-opacity', '1')
      })
    }

    function leave() {
      cancelAnimationFrame(frame)
      frame = 0
      element?.style.setProperty('--spotlight-opacity', '0')
      element?.style.removeProperty('--drift-x')
      element?.style.removeProperty('--drift-y')
    }

    window.addEventListener('pointermove', updatePointer, { passive: true })
    document.documentElement.addEventListener('pointerleave', leave)
    window.addEventListener('blur', leave)
    return () => {
      window.removeEventListener('pointermove', updatePointer)
      document.documentElement.removeEventListener('pointerleave', leave)
      window.removeEventListener('blur', leave)
      cancelAnimationFrame(frame)
    }
  }, [])

  return (
    <div ref={background} className={styles.background} aria-hidden="true">
      <div className={styles.orbits} />
      <div className={styles.spotlight} />
    </div>
  )
}
