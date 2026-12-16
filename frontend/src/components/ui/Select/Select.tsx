'use client'

import {
  useCallback,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react'
import { createPortal } from 'react-dom'

import { Skeleton } from '../Skeleton/Skeleton'
import { useSelectPopup } from './use-select-popup'

import styles from './Select.module.scss'

type OptionId = string | number | undefined
type SelectOption<Id> = { id: Id; name: string }

export function Select<Id extends OptionId>({
  label,
  showLabel,
  className,
  value,
  options,
  disabled,
  loading,
  onChange,
}: {
  label: string
  showLabel?: boolean
  className?: string
  value: Id
  options: readonly SelectOption<Id>[]
  disabled?: boolean
  loading?: boolean
  onChange: (value: Id) => void
}) {
  const id = useId()
  const listId = `${id}-options`
  const trigger = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const input = useRef({ text: '', time: 0 })
  const [highlighted, setHighlighted] = useState<number | null>(null)
  const selectedIndex = options.findIndex((option) => option.id === value)
  const isDisabled = loading || disabled || options.length === 0
  const open = highlighted !== null && !isDisabled
  const activeIndex = Math.min(
    highlighted ?? Math.max(0, selectedIndex),
    options.length - 1
  )

  const close = useCallback(() => {
    setHighlighted(null)
    input.current.text = ''
  }, [])
  useSelectPopup(open, trigger, list, close)

  useLayoutEffect(() => {
    const popup = list.current
    const option = popup?.children.item(activeIndex)
    if (!popup || !option) return
    const bounds = popup.getBoundingClientRect()
    const row = option.getBoundingClientRect()
    if (row.bottom > bounds.bottom)
      popup.scrollTop += row.bottom - bounds.bottom + 5
    if (row.top < bounds.top) popup.scrollTop += row.top - bounds.top - 5
  }, [open, activeIndex])

  function choose(index: number) {
    const option = options[index]
    close()
    if (option && option.id !== value) onChange(option.id)
  }

  function handleKey(event: KeyboardEvent<HTMLElement>) {
    if (event.nativeEvent.isComposing || event.ctrlKey || event.metaKey) return

    if (event.key === 'Tab') {
      if (open) choose(activeIndex)
      return
    }
    if (event.key === 'Escape') {
      if (open) {
        event.preventDefault()
        event.stopPropagation()
        close()
        trigger.current?.focus({ preventScroll: true })
      }
      return
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      if (open) choose(activeIndex)
      else setHighlighted(activeIndex)
      return
    }

    const last = options.length - 1
    const navigation = {
      ArrowDown: open && !event.altKey ? activeIndex + 1 : activeIndex,
      ArrowUp: open ? activeIndex - 1 : last,
      Home: 0,
      End: last,
      PageDown: activeIndex + 10,
      PageUp: activeIndex - 10,
    }
    if (Object.hasOwn(navigation, event.key)) {
      event.preventDefault()
      if (open && event.altKey && event.key === 'ArrowUp') choose(activeIndex)
      else
        setHighlighted(
          Math.max(
            0,
            Math.min(last, navigation[event.key as keyof typeof navigation])
          )
        )
      return
    }

    if (event.altKey || event.key.length !== 1) return
    const now = event.timeStamp
    const key = event.key.toLocaleLowerCase('ru')
    const previous = now - input.current.time < 700 ? input.current.text : ''
    const cycle = !previous || previous === key
    const text = cycle ? key : previous + key
    input.current = { text, time: now }
    const start = cycle && open ? activeIndex + 1 : 0
    const match = [...options.slice(start), ...options.slice(0, start)].find(
      ({ name }) => name.toLocaleLowerCase('ru').startsWith(text)
    )
    if (match) {
      event.preventDefault()
      setHighlighted(options.indexOf(match))
    }
  }

  return (
    <div
      className={className ? `${styles.select} ${className}` : styles.select}
    >
      {showLabel && (
        <label className={styles.label} htmlFor={id}>
          {label}
        </label>
      )}
      <button
        ref={trigger}
        id={id}
        className={styles.trigger}
        type="button"
        role="combobox"
        aria-label={label}
        aria-busy={loading || undefined}
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open ? `${listId}-${activeIndex}` : undefined}
        disabled={isDisabled}
        onKeyDown={handleKey}
        onClick={(event) => {
          event.currentTarget.focus({ preventScroll: true })
          if (open) close()
          else setHighlighted(activeIndex)
        }}
      >
        {loading ? (
          <Skeleton width="70%" height={14} />
        ) : (
          <span className={styles.value}>
            {options[selectedIndex]?.name ??
              String(value ?? 'Выберите вариант')}
          </span>
        )}
        <svg
          className={styles.chevron}
          viewBox="0 0 16 16"
          fill="none"
          aria-hidden="true"
        >
          <path d="m4 6 4 4 4-4" />
        </svg>
      </button>
      {open &&
        createPortal(
          <ul
            ref={list}
            id={listId}
            className={styles.list}
            role="listbox"
            aria-label={label}
            tabIndex={-1}
            onKeyDown={handleKey}
          >
            {options.map(({ id: optionId, name }, index) => (
              <li
                key={optionId === undefined ? 'empty' : `option-${optionId}`}
                id={`${listId}-${index}`}
                className={styles.option}
                role="option"
                aria-selected={index === selectedIndex}
                data-active={index === activeIndex}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  choose(index)
                  trigger.current?.focus({ preventScroll: true })
                }}
              >
                <span>{name}</span>
                {index === selectedIndex && (
                  <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
                    <path d="m3.75 8 2.75 2.75 5.75-5.5" />
                  </svg>
                )}
              </li>
            ))}
          </ul>,
          document.body
        )}
    </div>
  )
}
