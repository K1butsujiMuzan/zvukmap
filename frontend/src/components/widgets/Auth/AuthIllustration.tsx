import { useId } from 'react'

import styles from './Auth.module.scss'

export function AuthIllustration({ kind }: { kind: 'mail' | 'lock' }) {
  const fill = useId()
  const tint = `url(#${fill})`

  return (
    <div className={styles.illustration} aria-hidden="true">
      <svg className={styles.drawing} viewBox="0 0 160 128" fill="none">
        <defs>
          <linearGradient
            id={fill}
            x1="20"
            y1="15"
            x2="141"
            y2="120"
            gradientUnits="userSpaceOnUse"
          >
            <stop className={styles.gradientStart} />
            <stop offset="1" className={styles.gradientEnd} />
          </linearGradient>
        </defs>
        {kind === 'mail' ? (
          <>
            <path
              d="M22 44h116v53l-9 9H31l-9-9V44Z"
              fill={tint}
              className={styles.shape}
            />
            <g className={styles.letter}>
              <rect
                x="43"
                y="46"
                width="74"
                height="46"
                rx="4"
                className={styles.paper}
              />
              <path
                d="M54 57h33m-33 10h47m-47 10h28"
                className={styles.detail}
              />
            </g>
            <path
              d="M22 44l58 46 58-46v53l-9 9H31l-9-9V44Z"
              fill={tint}
              className={styles.shape}
            />
            <path d="m31 103 34-28m64 28L95 75" className={styles.detail} />
            <path
              d="M22 44h116L87 85a12 12 0 0 1-14 0L22 44Z"
              fill={tint}
              className={`${styles.shape} ${styles.flap}`}
            />
          </>
        ) : (
          <>
            <path
              d="M44 65V46c0-5 2-10 6-14l15-14c3-3 7-5 11-5h10c5 0 9 2 12 5l15 14c4 4 6 9 6 14v19h-18V47c0-2-1-4-3-6L87 31a7 7 0 0 0-5-2h-4c-2 0-4 1-6 2l-9 10c-2 2-2 4-2 6v18H44Z"
              fill={tint}
              className={`${styles.shape} ${styles.shackle}`}
            />
            <path
              d="M39 59h83l12 11v38l-10 10H36l-10-10V70l13-11Z"
              fill={tint}
              className={styles.shape}
            />
            <path d="m31 74 11-10h78l9 8" className={styles.detail} />
            <path
              d="m62 89 12 12 26-27"
              className={styles.check}
              pathLength="1"
            />
          </>
        )}
      </svg>
    </div>
  )
}
