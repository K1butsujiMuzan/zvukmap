import styles from './Auth.module.scss'

const providers = ['Google', 'GitHub'] as const
type Provider = (typeof providers)[number]

export function AuthProviders({
  onSelect,
}: {
  onSelect: (provider: Provider) => void
}) {
  return (
    <div className={styles.providers}>
      <p className={styles.divider}>или войти через</p>
      <div className={styles.providerButtons}>
        {providers.map((provider) => (
          <button
            key={provider}
            type="button"
            onClick={() => onSelect(provider)}
          >
            <ProviderIcon provider={provider} />
            {provider}
          </button>
        ))}
      </div>
    </div>
  )
}

function ProviderIcon({ provider }: { provider: Provider }) {
  return provider === 'Google' ? (
    <svg viewBox="0 0 48 48" aria-hidden="true">
      <path
        style={{ fill: '#4285f4' }}
        d="M43.6 20.5H24v7.9h11.3c-.5 2.6-2 4.7-4.3 6.2l6.6 5.2c3.9-3.6 6.4-8.8 6.4-15.1 0-1.4-.2-2.8-.4-4.2Z"
      />
      <path
        style={{ fill: '#34a853' }}
        d="M24 44c5.5 0 10.1-1.8 13.6-4.2L31 34.6c-1.8 1.2-4.1 1.8-7 1.8-5.3 0-9.8-3.6-11.4-8.4l-6.8 5.3C9.2 39.7 16 44 24 44Z"
      />
      <path
        style={{ fill: '#fbbc05' }}
        d="M12.6 28a12 12 0 0 1 0-8l-6.8-5.3a20 20 0 0 0 0 18.6l6.8-5.3Z"
      />
      <path
        style={{ fill: '#ea4335' }}
        d="M24 11.6c3 0 5.6 1 7.7 3l5.8-5.7A19.4 19.4 0 0 0 24 4c-8 0-14.8 4.3-18.2 10.7l6.8 5.3c1.6-4.8 6.1-8.4 11.4-8.4Z"
      />
    </svg>
  ) : (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 .75a11.25 11.25 0 0 0-3.56 21.92c.56.1.77-.24.77-.55v-2.1c-3.13.68-3.8-1.33-3.8-1.33-.5-1.3-1.25-1.65-1.25-1.65-1.03-.7.08-.69.08-.69 1.14.08 1.74 1.17 1.74 1.17 1.01 1.73 2.65 1.23 3.3.94.1-.73.39-1.23.7-1.51-2.5-.29-5.12-1.25-5.12-5.57 0-1.23.44-2.23 1.16-3.02-.11-.29-.5-1.44.11-2.99 0 0 .95-.3 3.09 1.15a10.7 10.7 0 0 1 5.62 0c2.14-1.45 3.08-1.15 3.08-1.15.62 1.55.23 2.7.12 2.99.72.79 1.16 1.79 1.16 3.02 0 4.33-2.63 5.28-5.14 5.56.4.35.76 1.04.76 2.1v3.08c0 .31.2.65.78.54A11.25 11.25 0 0 0 12 .75Z" />
    </svg>
  )
}
