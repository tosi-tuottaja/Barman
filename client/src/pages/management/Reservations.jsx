import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Search, Trash2, UserRoundCheck, X } from 'lucide-react'
import { deleteReservation, updateReservation } from '../../api'
import Panel from '../../components/Panel'
import SectionTitle from '../../components/SectionTitle'
import StatusBadge from '../../components/StatusBadge'
import { useLanguage } from '../../context/useLanguage'

const activeStatuses = ['PENDING', 'CONFIRMED', 'SEATED']

function toMinutes(time) {
  const [hours, minutes] = time.split(':').map(Number)
  return hours * 60 + minutes
}

export default function ReservationsPage({ reservations, tables, onRefresh, modules }) {
  const { t } = useLanguage()
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('ALL')
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState(null)
  const [hiddenReservationIds, setHiddenReservationIds] = useState([])
  const [undoToast, setUndoToast] = useState('')
  const [undoSeconds, setUndoSeconds] = useState(6)
  const undoRecordRef = useRef(null)
  const undoTimerRef = useRef(null)
  const countdownTimerRef = useRef(null)

  const visibleReservations = useMemo(
    () => reservations.filter((reservation) => !hiddenReservationIds.includes(reservation.id)),
    [hiddenReservationIds, reservations],
  )
  const filtered = useMemo(() => visibleReservations.filter((reservation) => {
    const guest = reservation.guestName || reservation.customerName || ''
    const contact = reservation.guestEmail || reservation.guestPhone || reservation.customerEmail || ''
    const matchesSearch = `${guest} ${contact}`.toLowerCase().includes(search.toLowerCase())
    return matchesSearch && (filter === 'ALL' || reservation.status === filter)
  }), [filter, search, visibleReservations])

  function clearUndoTimers() {
    window.clearTimeout(undoTimerRef.current)
    window.clearInterval(countdownTimerRef.current)
    undoTimerRef.current = null
    countdownTimerRef.current = null
  }

  function startUndo(record) {
    clearUndoTimers()
    undoRecordRef.current = record
    setUndoToast(record.type)
    setUndoSeconds(6)
    countdownTimerRef.current = window.setInterval(() => {
      setUndoSeconds((seconds) => Math.max(0, seconds - 1))
    }, 1000)
    undoTimerRef.current = window.setTimeout(() => {
      if (undoRecordRef.current !== record) return
      undoRecordRef.current = null
      clearUndoTimers()
      setUndoToast('')
      if (record.type === 'delete') {
        deleteReservation(record.reservation.id)
          .then(() => onRefresh().catch((requestError) => setError(requestError.message)))
          .catch((requestError) => {
            setHiddenReservationIds((ids) => ids.filter((id) => id !== record.reservation.id))
            setError(requestError.message)
          })
      }
    }, 6000)
  }

  useEffect(() => () => clearUndoTimers(), [])

  async function finalizePendingDelete() {
    const record = undoRecordRef.current
    if (record?.type !== 'delete') return
    clearUndoTimers()
    undoRecordRef.current = null
    setUndoToast('')
    try {
      await deleteReservation(record.reservation.id)
    } catch (requestError) {
      setHiddenReservationIds((ids) => ids.filter((id) => id !== record.reservation.id))
      throw requestError
    }
    try {
      await onRefresh()
    } catch (requestError) {
      setError(requestError.message)
    }
  }

  async function changeStatus(reservation, status) {
    setError('')
    try {
      await finalizePendingDelete()
      setBusyId(reservation.id)
      const data = { status }
      if (status === 'SEATED' && !reservation.tableId) {
        const duration = modules?.bookingDuration || 120
        const table = tables
          .filter((item) => item.status === 'AVAILABLE' && item.capacity >= reservation.partySize)
          .filter((item) => !(item.reservations || []).some((booking) => (
            booking.date === reservation.date
            && activeStatuses.includes(booking.status)
            && Math.abs(toMinutes(booking.time) - toMinutes(reservation.time)) < duration
          )))
          .sort((a, b) => a.capacity - b.capacity)[0]
        if (!table) {
          setError(t('reservations.noTable'))
          return
        }
        data.tableId = table.id
      }
      await updateReservation(reservation.id, data)
      startUndo({
        type: 'updated',
        reservationId: reservation.id,
        status: reservation.status,
        tableId: reservation.tableId ?? null,
      })
      await onRefresh()
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusyId(null)
    }
  }

  async function removeReservation(reservation) {
    setError('')
    try {
      await finalizePendingDelete()
      setHiddenReservationIds((ids) => [...ids, reservation.id])
      startUndo({ type: 'delete', reservation })
    } catch (requestError) {
      setError(requestError.message)
    }
  }

  async function undoLastAction() {
    const record = undoRecordRef.current
    if (!record) return
    clearUndoTimers()
    undoRecordRef.current = null
    setUndoToast('')
    if (record.type === 'delete') {
      setHiddenReservationIds((ids) => ids.filter((id) => id !== record.reservation.id))
      return
    }
    setBusyId(record.reservationId)
    setError('')
    try {
      await updateReservation(record.reservationId, {
        status: record.status,
        tableId: record.tableId,
      })
      await onRefresh()
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusyId(null)
    }
  }

  return (
    <>
      <SectionTitle
        eyebrow={t('reservations.eyebrow')}
        title={t('reservations.title')}
        description={t('reservations.description')}
      />
      <Panel title={t('reservations.title')} label={`${visibleReservations.length} ${t('dashboard.activeBookings')}`}>
        <div className="table-toolbar">
          <label className="search-box">
            <Search size={16} />
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t('reservations.search')} />
          </label>
          <select className="select-control" value={filter} onChange={(event) => setFilter(event.target.value)} aria-label={t('common.status')}>
            <option value="ALL">{t('reservations.allStatuses')}</option>
            {['PENDING', 'CONFIRMED', 'SEATED', 'COMPLETED', 'CANCELLED'].map((status) => (
              <option key={status} value={status}>{t(`status.${status}`)}</option>
            ))}
          </select>
        </div>
        {error && <div className="inline-error" role="alert">{error}</div>}
        <div className="table-scroll reservation-table-scroll">
          <table className="data-table reservation-table">
            <thead>
              <tr>
                <th>{t('dashboard.guest')}</th>
                <th>{t('common.date')}</th>
                <th>{t('common.time')}</th>
                <th>{t('reservations.party')}</th>
                <th>{t('reservations.table')}</th>
                <th>{t('dashboard.notes')}</th>
                <th>{t('common.status')}</th>
                <th className="reservations-actions-column">{t('common.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((reservation) => {
                const name = reservation.guestName || reservation.customerName || '—'
                const contact = reservation.guestEmail || reservation.guestPhone || reservation.customerEmail || '—'
                const tableName = reservation.table?.name || '—'
                return (
                  <tr key={reservation.id}>
                    <td>
                      <div className="guest-cell">
                        <span className="guest-avatar">{name.charAt(0)}</span>
                        <div><strong>{name}</strong><span>{contact}</span></div>
                      </div>
                    </td>
                    <td>{reservation.date}</td>
                    <td>{reservation.time}</td>
                    <td>{reservation.partySize}</td>
                    <td><span className="table-name-badge">{tableName}</span></td>
                    <td>
                      {reservation.notes
                        ? <span className="reservation-note-badge" title={reservation.notes}>{reservation.notes}</span>
                        : '—'}
                    </td>
                    <td><StatusBadge status={reservation.status} /></td>
                    <td className="reservations-actions-column">
                      <div className="row-actions reservation-actions">
                        {reservation.status === 'PENDING' && (
                          <button className="small-action confirm-action" type="button" disabled={busyId === reservation.id} onClick={() => changeStatus(reservation, 'CONFIRMED')} title={t('reservations.confirm')} aria-label={`${t('reservations.confirm')} ${name}`}>
                            <Check size={14} /><span>{t('reservations.confirm')}</span>
                          </button>
                        )}
                        {['PENDING', 'CONFIRMED'].includes(reservation.status) && (
                          <button className="small-action seat-action" type="button" disabled={busyId === reservation.id} onClick={() => changeStatus(reservation, 'SEATED')} title={t('reservations.seat')} aria-label={`${t('reservations.seat')} ${name}`}>
                            <UserRoundCheck size={14} /><span>{t('reservations.seat')}</span>
                          </button>
                        )}
                        {['CONFIRMED', 'SEATED'].includes(reservation.status) && (
                          <button className="small-action complete-action" type="button" disabled={busyId === reservation.id} onClick={() => changeStatus(reservation, 'COMPLETED')} title={t('reservations.complete')} aria-label={`${t('reservations.complete')} ${name}`}>
                            <Check size={14} /><span>{t('reservations.complete')}</span>
                          </button>
                        )}
                        {activeStatuses.includes(reservation.status) && (
                          <button className="small-action cancel-action" type="button" disabled={busyId === reservation.id} onClick={() => changeStatus(reservation, 'CANCELLED')} title={t('reservations.cancel')} aria-label={`${t('reservations.cancel')} ${name}`}>
                            <X size={14} /><span>{t('reservations.cancel')}</span>
                          </button>
                        )}
                        <button className="small-action cancel-action delete-reservation-action" type="button" disabled={busyId === reservation.id} onClick={() => removeReservation(reservation)} title={t('reservations.remove')} aria-label={`${t('reservations.remove')} ${name}`}>
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
              {filtered.length === 0 && (
                <tr><td colSpan="8"><div className="empty-state">{t('reservations.noResults')}</div></td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Panel>
      {undoToast && (
        <div className="reservation-undo-toast" role="status" aria-live="polite">
          <span>{t(undoToast === 'delete' ? 'reservations.deletedUndo' : 'reservations.updatedUndo')}</span>
          <span className="reservation-undo-countdown">{undoSeconds}s</span>
          <button type="button" onClick={undoLastAction}>{t('common.undo')}</button>
        </div>
      )}
    </>
  )
}
