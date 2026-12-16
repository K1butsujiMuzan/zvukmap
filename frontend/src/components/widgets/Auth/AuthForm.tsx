'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'

import { PAGES_CONFIG } from '@/shared/configs/pages.config'

import { AuthField } from './AuthField'
import { AuthIllustration } from './AuthIllustration'
import { AuthProviders } from './AuthProviders'
import styles from './Auth.module.scss'

export type AuthMode = 'login' | 'register' | 'forgot' | 'reset'

const titles = {
  login: 'Авторизация',
  register: 'Регистрация',
  forgot: 'Восстановление пароля',
  reset: 'Смена пароля',
} as const

const submitLabels = {
  login: 'Войти',
  register: 'Зарегистрироваться',
  forgot: 'Подтвердить',
  reset: 'Сохранить',
} as const

const fieldOrder = ['email', 'password', 'confirm', 'consent'] as const
type Field = (typeof fieldOrder)[number]
type Errors = Partial<Record<Field, string>>
type Result = { kind: 'mail'; email: string } | { kind: 'lock' }

const PASSWORD_HINT = 'Не менее 8 символов, без пробелов.'

export function AuthForm({ mode }: { mode: AuthMode }) {
  const [errors, setErrors] = useState<Errors>({})
  const [notice, setNotice] = useState('')
  const [result, setResult] = useState<Result>()
  const policy = useRef<HTMLDialogElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const choosesPassword = mode === 'register' || mode === 'reset'
  const hasProviders = mode === 'login' || mode === 'register'

  useEffect(() => {
    if (result) heading.current?.focus()
  }, [result])

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    // The local prototype uses IDs so credentials are never form request fields.
    const input = (field: Field) =>
      form.elements.namedItem(`auth-${field}`) as HTMLInputElement | null
    const email = input('email')
    const password = input('password')?.value ?? ''
    const confirm = input('confirm')?.value ?? ''
    const nextErrors: Errors = {}

    if (email && !email.validity.valid) {
      nextErrors.email = email.value
        ? 'Введите корректный адрес почты.'
        : 'Укажите почту.'
    }
    if (mode === 'login' && !password) {
      nextErrors.password = 'Введите пароль.'
    }
    if (choosesPassword) {
      if (password.length < 8 || /\s/.test(password)) {
        nextErrors.password = PASSWORD_HINT
      }
      if (!confirm || password !== confirm) {
        nextErrors.confirm = confirm
          ? 'Пароли должны совпадать.'
          : 'Подтвердите пароль.'
      }
    }
    if (mode === 'register' && !input('consent')?.checked) {
      nextErrors.consent = 'Подтвердите согласие для продолжения.'
    }

    setErrors(nextErrors)
    setNotice('')
    const invalidField = fieldOrder.find((field) => nextErrors[field])
    if (invalidField) {
      input(invalidField)?.focus()
      return
    }

    if (mode === 'forgot' && email) {
      setResult({ kind: 'mail', email: email.value })
    } else if (mode === 'reset') {
      setResult({ kind: 'lock' })
    } else {
      form.reset()
      setNotice(
        mode === 'login'
          ? 'Форма проверена. Вход станет доступен после подключения сервера.'
          : 'Форма проверена. Создание аккаунта станет доступно после подключения сервера.'
      )
    }
  }

  return (
    <section className={styles.card} aria-labelledby="auth-title">
      <h1
        className={styles.title}
        id="auth-title"
        ref={heading}
        tabIndex={result ? -1 : undefined}
      >
        {result
          ? result.kind === 'mail'
            ? 'Проверьте почту'
            : 'Пароль обновлён'
          : titles[mode]}
      </h1>

      {result ? (
        <div className={styles.result}>
          <p>
            {result.kind === 'mail' ? (
              <>
                После подключения сервера ссылка для восстановления придёт на{' '}
                <strong>{result.email}</strong>, если на этот адрес
                зарегистрирован аккаунт.
              </>
            ) : (
              'Вы прошли демонстрацию смены пароля. Вход с новым паролем станет доступен после подключения сервера.'
            )}
          </p>
          <AuthIllustration kind={result.kind} />
          <Link className={styles.primary} href={PAGES_CONFIG.LOGIN}>
            На страницу авторизации
          </Link>
          {result.kind === 'mail' && (
            <Link
              className={styles.textLink}
              href={PAGES_CONFIG.RESET_PASSWORD}
            >
              Посмотреть смену пароля
            </Link>
          )}
        </div>
      ) : (
        <>
          <form
            className={styles.form}
            method="post"
            noValidate
            onSubmit={submit}
            onChange={(event) => {
              const target = event.target
              if (!(target instanceof HTMLInputElement)) return

              const field = fieldOrder.find(
                (key) => `auth-${key}` === target.id
              )
              if (!field) return
              setErrors((current) => ({
                ...current,
                [field]: undefined,
                ...(field === 'password' ? { confirm: undefined } : {}),
              }))
              if (notice) setNotice('')
            }}
          >
            {mode !== 'reset' && (
              <AuthField
                id="auth-email"
                label="Почта"
                type="email"
                autoComplete="email"
                hint={
                  mode === 'forgot'
                    ? 'Введите почту, которую указали при регистрации.'
                    : undefined
                }
                error={errors.email}
              />
            )}
            {mode !== 'forgot' && (
              <AuthField
                id="auth-password"
                label={mode === 'reset' ? 'Новый пароль' : 'Пароль'}
                type="password"
                autoComplete={
                  choosesPassword ? 'new-password' : 'current-password'
                }
                hint={
                  choosesPassword && !errors.password
                    ? PASSWORD_HINT
                    : undefined
                }
                error={errors.password}
              />
            )}
            {choosesPassword && (
              <AuthField
                id="auth-confirm"
                label="Подтверждение пароля"
                type="password"
                autoComplete="new-password"
                error={errors.confirm}
              />
            )}
            {mode === 'register' && (
              <div>
                <div className={styles.consent}>
                  <input
                    id="auth-consent"
                    type="checkbox"
                    aria-label="Согласен на обработку персональных данных"
                    aria-invalid={Boolean(errors.consent)}
                    aria-describedby={
                      errors.consent ? 'auth-consent-error' : undefined
                    }
                    required
                  />
                  <span>
                    <label htmlFor="auth-consent">Согласен на </label>
                    <button
                      className={styles.textLink}
                      type="button"
                      onClick={() => policy.current?.showModal()}
                    >
                      обработку персональных данных
                    </button>
                  </span>
                </div>
                {errors.consent && (
                  <p
                    className={styles.error}
                    id="auth-consent-error"
                    role="alert"
                  >
                    {errors.consent}
                  </p>
                )}
              </div>
            )}
            <button type="submit" className={styles.primary}>
              {submitLabels[mode]}
            </button>
          </form>

          {hasProviders && (
            <AuthProviders
              onSelect={(provider) =>
                setNotice(
                  `Вход через ${provider} станет доступен после подключения сервера.`
                )
              }
            />
          )}
          {notice && (
            <p className={styles.notice} role="status">
              {notice}
            </p>
          )}
        </>
      )}

      <AuthLinks mode={mode} />

      {mode === 'register' && (
        <dialog
          ref={policy}
          className={styles.dialog}
          aria-labelledby="auth-policy-title"
        >
          <h2 id="auth-policy-title">Обработка персональных данных</h2>
          <p>
            Текст политики появится при запуске регистрации. Сейчас можно
            проверить форму в демонстрационном режиме.
          </p>
          <form method="dialog">
            <button className={styles.primary} type="submit">
              Закрыть
            </button>
          </form>
        </dialog>
      )}
    </section>
  )
}

function AuthLinks({ mode }: { mode: AuthMode }) {
  return (
    <div className={styles.links}>
      {mode !== 'register' && (
        <p>
          Впервые у нас?{' '}
          <Link className={styles.textLink} href={PAGES_CONFIG.REGISTER}>
            Зарегистрироваться
          </Link>
        </p>
      )}
      {mode !== 'login' && (
        <p>
          Уже есть аккаунт?{' '}
          <Link className={styles.textLink} href={PAGES_CONFIG.LOGIN}>
            Авторизоваться
          </Link>
        </p>
      )}
      {mode === 'login' && (
        <p>
          Забыли пароль?{' '}
          <Link className={styles.textLink} href={PAGES_CONFIG.FORGOT_PASSWORD}>
            Восстановить
          </Link>
        </p>
      )}
    </div>
  )
}
