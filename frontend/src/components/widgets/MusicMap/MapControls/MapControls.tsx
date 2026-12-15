import styles from './MapControls.module.scss'

type Props = {
  canZoomIn: boolean
  canZoomOut: boolean
  isMapOnly: boolean
  onZoomIn: () => void
  onZoomOut: () => void
  onResetView: () => void
  onToggleMapOnly: () => void
}

export function MapControls({
  canZoomIn,
  canZoomOut,
  isMapOnly,
  onZoomIn,
  onZoomOut,
  onResetView,
  onToggleMapOnly,
}: Props) {
  const mapOnlyLabel = isMapOnly
    ? 'Вернуть интерфейс карты'
    : 'Режим чистой карты'

  return (
    <div
      className={styles.controls}
      role="group"
      aria-label="Управление картой"
    >
      {!isMapOnly && (
        <>
          <button
            type="button"
            aria-label="Приблизить"
            title="Приблизить"
            disabled={!canZoomIn}
            onClick={onZoomIn}
          >
            <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M5 12h14M12 5v14" />
            </svg>
          </button>
          <button
            type="button"
            aria-label="Отдалить"
            title="Отдалить"
            disabled={!canZoomOut}
            onClick={onZoomOut}
          >
            <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M5 12h14" />
            </svg>
          </button>
          <button
            type="button"
            aria-label="Вернуться к мировому обзору"
            title="Вернуться к мировому обзору"
            onClick={onResetView}
          >
            <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="m3 10 9-7 9 7M5 9v12h5v-6h4v6h5V9" />
            </svg>
          </button>
        </>
      )}
      <button
        type="button"
        aria-label={mapOnlyLabel}
        title={mapOnlyLabel}
        onClick={onToggleMapOnly}
      >
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d={
              isMapOnly
                ? 'M9 3v6H3m12-6v6h6M3 15h6v6m12-6h-6v6'
                : 'M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6'
            }
          />
        </svg>
      </button>
    </div>
  )
}
