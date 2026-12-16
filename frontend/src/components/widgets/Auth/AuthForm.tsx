'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { Skeleton } from '@/components/ui/Skeleton/Skeleton'
import type { FormEvent } from 'react'

import {
  AuthError,
  getSession,
  requestPasswordReset,
  resetPassword,
  signIn,
  signUp,
} from '@/services/auth/auth-client'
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

const fieldOrder = ['name', 'email', 'password', 'confirm', 'consent'] as const
type Field = (typeof fieldOrder)[number]
type Errors = Partial<Record<Field, string>>
type Result = { kind: 'mail'; email: string } | { kind: 'lock' }

const PASSWORD_HINT = 'От 8 до 128 символов, без пробелов.'

export function AuthForm({
  mode,
  resetToken,
}: {
  mode: AuthMode
  resetToken?: string
}) {
  const [errors, setErrors] = useState<Errors>({})
  const [notice, setNotice] = useState('')
  const [result, setResult] = useState<Result>()
  const [submitting, setSubmitting] = useState(false)
  const submission = useRef(false)
  const policy = useRef<HTMLDialogElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const router = useRouter()
  const choosesPassword = mode === 'register' || mode === 'reset'
  const hasProviders = mode === 'login' || mode === 'register'

  useEffect(() => {
    if (result) heading.current?.focus()
  }, [result])

  async function finishSignIn() {
    if (!(await getSession())) throw new AuthError('SESSION_MISSING', 502)
    router.replace(PAGES_CONFIG.MAIN)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submission.current) return

    const form = event.currentTarget
    const input = (field: Field) =>
      form.elements.namedItem(`auth-${field}`) as HTMLInputElement | null
    const email = input('email')
    const name = input('name')?.value.trim() ?? ''
    const password = input('password')?.value ?? ''
    const confirm = input('confirm')?.value ?? ''
    const nextErrors: Errors = {}

    if (mode === 'register' && !name) {
      nextErrors.name = 'Укажите имя.'
    }
    if (email && !email.validity.valid) {
      nextErrors.email = email.value
        ? 'Введите корректный адрес почты.'
        : 'Укажите почту.'
    }
    if (mode === 'login' && !password) {
      nextErrors.password = 'Введите пароль.'
    }
    if (choosesPassword) {
      if (password.length < 8 || password.length > 128 || /\s/.test(password)) {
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

    const credentials = { email: email?.value.trim() ?? '', password }
    submission.current = true
    setSubmitting(true)

    try {
      switch (mode) {
        case 'login':
          await signIn(credentials)
          await finishSignIn()
          break
        case 'register': {
          const { signedIn } = await signUp({ ...credentials, name })
          if (signedIn) {
            await finishSignIn()
          } else {
            form.reset()
            setNotice('Регистрация завершена. Продолжите через форму входа.')
          }
          break
        }
        case 'forgot':
          await requestPasswordReset(
            credentials.email,
            new URL(PAGES_CONFIG.RESET_PASSWORD, window.location.origin).href
          )
          setResult({ kind: 'mail', email: credentials.email })
          break
        case 'reset':
          if (resetToken) {
            await resetPassword(resetToken, password)
            setResult({ kind: 'lock' })
            window.history.replaceState(null, '', PAGES_CONFIG.RESET_PASSWORD)
          }
          break
      }
    } catch (error) {
      setNotice(authErrorMessage(error))
    } finally {
      submission.current = false
      setSubmitting(false)
    }
  }

  if (mode === 'reset' && !resetToken && !result) {
    return (
      <section className={styles.card} aria-labelledby="auth-title">
        <h1 className={styles.title} id="auth-title">
          {titles.reset}
        </h1>
        <p className={styles.notice}>
          Ссылка недействительна или срок её действия истёк.
        </p>
        <Link className={styles.primary} href={PAGES_CONFIG.FORGOT_PASSWORD}>
          Запросить новую ссылку
        </Link>
        <AuthLinks mode={mode} />
      </section>
    )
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
                Если на адрес <strong>{result.email}</strong> зарегистрирован
                аккаунт, туда придёт ссылка для восстановления пароля.
              </>
            ) : (
              'Теперь вы можете войти с новым паролем.'
            )}
          </p>
          <AuthIllustration kind={result.kind} />
          <Link className={styles.primary} href={PAGES_CONFIG.LOGIN}>
            На страницу авторизации
          </Link>
        </div>
      ) : (
        <>
          <form
            className={styles.form}
            method="post"
            aria-busy={submitting}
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
            {mode === 'register' && (
              <AuthField
                id="auth-name"
                label="Имя"
                type="text"
                autoComplete="name"
                maxLength={100}
                error={errors.name}
              />
            )}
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
            <button
              type="submit"
              className={styles.primary}
              disabled={submitting}
              aria-label={submitting ? 'Отправляем форму…' : undefined}
            >
              {submitting ? (
                <Skeleton width="55%" height={16} />
              ) : (
                submitLabels[mode]
              )}
            </button>
          </form>

          {hasProviders && (
            <AuthProviders
              onSelect={(provider) =>
                setNotice(`Вход через ${provider} пока недоступен.`)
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
            Для регистрации нужны имя и адрес электронной почты. Полный текст
            политики будет опубликован отдельно.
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

const authErrors: Record<string, string> = {
  INVALID_EMAIL: 'Введите корректный адрес почты.',
  INVALID_EMAIL_OR_PASSWORD: 'Неверная почта или пароль.',
  EMAIL_NOT_VERIFIED:
    'Подтвердите почту по ссылке из письма и попробуйте войти снова.',
  USER_ALREADY_EXISTS: 'На эту почту уже зарегистрирован аккаунт.',
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL:
    'На эту почту уже зарегистрирован аккаунт.',
  PASSWORD_TOO_SHORT: PASSWORD_HINT,
  PASSWORD_TOO_LONG: PASSWORD_HINT,
  RESET_PASSWORD_DISABLED: 'Отправка писем для восстановления пока недоступна.',
  INVALID_TOKEN: 'Ссылка недействительна или устарела. Запросите новую.',
  TOKEN_EXPIRED: 'Срок действия ссылки истёк. Запросите новую.',
  INVALID_ORIGIN: 'Адрес этого сайта пока не разрешён сервером авторизации.',
  INVALID_REDIRECT_URL:
    'Адрес страницы восстановления пока не разрешён сервером.',
  INVALID_CALLBACK_URL:
    'Адрес страницы восстановления пока не разрешён сервером.',
  SESSION_MISSING:
    'Сеанс не сохранился. Проверьте настройки cookie и попробуйте войти снова.',
  AUTH_UNAVAILABLE: 'Сервер авторизации временно недоступен. Попробуйте позже.',
}

function authErrorMessage(error: unknown) {
  if (error instanceof AuthError) {
    if (Object.hasOwn(authErrors, error.code)) return authErrors[error.code]
    if (error.status === 401) return 'Неверная почта или пароль.'
    if (error.status === 429)
      return 'Слишком много попыток. Попробуйте чуть позже.'
  }
  return 'Не удалось выполнить запрос. Попробуйте ещё раз.'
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
