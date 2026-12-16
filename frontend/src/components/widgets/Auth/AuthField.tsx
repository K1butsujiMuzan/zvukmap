import { useState } from 'react'

import styles from './Auth.module.scss'

export function AuthField({
  id,
  label,
  type,
  autoComplete,
  hint,
  error,
  maxLength,
}: {
  id: string
  label: string
  type: 'email' | 'password' | 'text'
  autoComplete: 'email' | 'current-password' | 'new-password' | 'name'
  hint?: string
  error?: string
  maxLength?: number
}) {
  const [revealed, setRevealed] = useState(false)
  const password = type === 'password'

  return (
    <div className={styles.field}>
      <label htmlFor={id}>{label}</label>
      <div className={styles.fieldControl} data-invalid={Boolean(error)}>
        <input
          id={id}
          type={revealed ? 'text' : type}
          placeholder={
            password
              ? '••••••••'
              : type === 'email'
                ? 'name@example.com'
                : 'Ваше имя'
          }
          autoComplete={autoComplete}
          autoCapitalize={type === 'text' ? 'words' : 'none'}
          spellCheck={false}
          maxLength={maxLength}
          aria-invalid={Boolean(error)}
          aria-describedby={
            error ? `${id}-error` : hint ? `${id}-hint` : undefined
          }
          required
        />
        {password && (
          <button
            type="button"
            className={styles.reveal}
            aria-label={`Показать ${label.toLocaleLowerCase('ru')}`}
            aria-pressed={revealed}
            aria-controls={id}
            onClick={() => setRevealed((value) => !value)}
          >
            <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M2 12s3.7-6.3 10-6.3S22 12 22 12s-3.7 6.3-10 6.3S2 12 2 12Z" />
              <circle cx="12" cy="12" r="2.7" />
              {revealed && <path d="M3 3l18 18" />}
            </svg>
          </button>
        )}
      </div>
      {hint && (
        <p className={styles.hint} id={`${id}-hint`}>
          {hint}
        </p>
      )}
      {error && (
        <p className={styles.error} id={`${id}-error`} role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
