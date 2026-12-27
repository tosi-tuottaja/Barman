import { useLanguage } from '../context/useLanguage'

const statusClasses = {
  CONFIRMED: 'status-confirmed',
  PENDING: 'status-pending',
  SEATED: 'status-seated',
  CANCELLED: 'status-cancelled',
  COMPLETED: 'status-completed',
  AVAILABLE: 'status-available',
  RESERVED: 'status-reserved',
  OCCUPIED: 'status-occupied',
}

export default function StatusBadge({ status }) {
  const { t } = useLanguage()
  const normalized = String(status || 'PENDING').toUpperCase()

  return (
    <span
      className={`status-badge ${statusClasses[normalized] || ''}`}
    >
      <span className="status-dot" />
      {t(`status.${normalized}`)}
    </span>
  )
}