import { useLayoutEffect, type RefObject } from 'react'

const VIEWPORT_MARGIN = 8
const POPUP_GAP = 5
const MIN_WIDTH = 160
const MAX_HEIGHT = 280

export function useSelectPopup(
  open: boolean,
  triggerRef: RefObject<HTMLButtonElement | null>,
  listRef: RefObject<HTMLUListElement | null>,
  onClose: () => void
) {
  useLayoutEffect(() => {
    const trigger = triggerRef.current
    const list = listRef.current
    if (!open || !trigger || !list) return

    const dismissOutside = (event: Event) => {
      const target = event.target
      if (
        target instanceof Node &&
        !trigger.contains(target) &&
        !list.contains(target)
      ) {
        onClose()
      }
    }

    function updateOnScroll(event: Event) {
      if (event.target !== list) updatePosition()
    }

    const updatePosition = () => positionPopup(trigger, list)
    const resize = new ResizeObserver(updatePosition)
    const visibility = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) onClose()
    })

    updatePosition()
    resize.observe(trigger)
    visibility.observe(trigger)
    document.addEventListener('pointerdown', dismissOutside, true)
    document.addEventListener('focusin', dismissOutside)
    window.addEventListener('resize', updatePosition)
    window.addEventListener('scroll', updateOnScroll, true)
    const viewport = window.visualViewport
    viewport?.addEventListener('resize', updatePosition)
    viewport?.addEventListener('scroll', updatePosition)

    return () => {
      resize.disconnect()
      visibility.disconnect()
      document.removeEventListener('pointerdown', dismissOutside, true)
      document.removeEventListener('focusin', dismissOutside)
      window.removeEventListener('resize', updatePosition)
      window.removeEventListener('scroll', updateOnScroll, true)
      viewport?.removeEventListener('resize', updatePosition)
      viewport?.removeEventListener('scroll', updatePosition)
    }
  }, [open, triggerRef, listRef, onClose])
}

function positionPopup(trigger: HTMLButtonElement, list: HTMLUListElement) {
  const rect = trigger.getBoundingClientRect()
  const viewport = window.visualViewport
  const viewportTop = viewport?.offsetTop ?? 0
  const viewportLeft = viewport?.offsetLeft ?? 0
  const viewportWidth = viewport?.width ?? document.documentElement.clientWidth
  const viewportHeight =
    viewport?.height ?? document.documentElement.clientHeight
  const leftEdge = viewportLeft + VIEWPORT_MARGIN
  const rightEdge = viewportLeft + viewportWidth - VIEWPORT_MARGIN
  const bottomEdge = viewportTop + viewportHeight - VIEWPORT_MARGIN
  const width = Math.min(Math.max(rect.width, MIN_WIDTH), rightEdge - leftEdge)
  const left = Math.max(leftEdge, Math.min(rect.left, rightEdge - width))
  const below = bottomEdge - rect.bottom - POPUP_GAP
  const above = rect.top - viewportTop - VIEWPORT_MARGIN - POPUP_GAP

  list.style.width = `${width}px`
  const naturalHeight = Math.min(list.scrollHeight + 2, MAX_HEIGHT)
  const openAbove = below < naturalHeight && above > below
  const height = Math.max(0, Math.min(naturalHeight, openAbove ? above : below))

  list.style.left = `${left}px`
  list.style.maxHeight = `${height}px`
  list.style.top = `${openAbove ? rect.top - POPUP_GAP - height : rect.bottom + POPUP_GAP}px`
}
