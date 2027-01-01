import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, CalendarDays, Plus, Users } from 'lucide-react'
import { createReservation } from '../../api'
import Panel from '../../components/Panel'
import SectionTitle from '../../components/SectionTitle'
import StatusBadge from '../../components/StatusBadge'
import { useLanguage } from '../../context/useLanguage'

const activeStatuses = ['PENDING', 'CONFIRMED', 'SEATED']

function localDate(date = new Date()) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function nextTimeSlot() {
  const now = new Date()
  const minutes = now.getMinutes()
  now.setMinutes(minutes < 30 ? 30 : 0, 0, 0)
  if (minutes >= 30) now.setHours(now.getHours() + 1)
  return {
    date: localDate(now),
    time: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
  }
}

function minutesFromTime(time) {
  const [hours, minutes] = time.split(':').map(Number)
  return hours * 60 + minutes
}

function tableIsFree(table, date, time, duration) {
  if (table.status !== 'AVAILABLE') return false
  const start = minutesFromTime(time)
  return !(table.reservations || []).some((reservation) => (
    reservation.date === date
    && activeStatuses.includes(reservation.status)
    && Math.abs(start - minutesFromTime(reservation.time)) < duration
  ))
}

export default function Dashboard({
  reservations,
  tables,
  onRefresh,
  modules,
  navigate,
  walkInReadyCount,
  walkInAvailabilityError,
  refreshWalkInAvailability,
}) {
  const { t, language } = useLanguage()
  const [now, setNow] = useState(() => new Date())
  const [modal, setModal] = useState('')
  const [guestName, setGuestName] = useState('')
  const [guestEmail, setGuestEmail] = useState('')
  const [guestPhone, setGuestPhone] = useState('')
  const [partySize, setPartySize] = useState(2)
  const [date, setDate] = useState(() => localDate())
  const [time, setTime] = useState(() => nextTimeSlot().time)
  const [tableId, setTableId] = useState('')
  const [staffOverride, setStaffOverride] = useState(false)
  const [notes, setNotes] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60000)
    return () => window.clearInterval(timer)
  }, [])

  const tonight = useMemo(() => reservations
    .filter((reservation) => reservation.date === localDate(now) && activeStatuses.includes(reservation.status))
    .sort((a, b) => a.time.localeCompare(b.time)), [reservations, now])
  const covers = tonight.reduce((sum, reservation) => sum + reservation.partySize, 0)
  const currentMinutes = now.getHours() * 60 + now.getMinutes()
  const nextArrival = tonight.find((reservation) => minutesFromTime(reservation.time) >= currentMinutes)
  const walkInTables = tables
    .filter((table) => (
      (staffOverride || table.capacity >= Number(partySize))
      && tableIsFree(table, date, time, modules.bookingDuration)
    ))
    .sort((a, b) => a.capacity - b.capacity || a.name.localeCompare(b.name))
  const selectedTableId = tableId || (modal === 'walkin' ? String(walkInTables[0]?.id || '') : '')

  function openModal(type) {
    const slot = type === 'walkin' ? { date: localDate(), time: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}` } : nextTimeSlot()
    setModal(type)
    setGuestName('')
    setGuestEmail('')
    setGuestPhone('')
    setPartySize(2)
    setStaffOverride(false)
    setDate(slot.date)
    setTime(slot.time)
    setTableId('')
    setNotes('')
    setError('')
  }

  async function submitBooking(event) {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      const party = Number(partySize)
      if (!Number.isInteger(party) || party < 1 || party > 20) {
        setError(t('dashboard.partySizeRange'))
        return
      }
      const selectedTable = tables.find((table) => String(table.id) === String(selectedTableId))
      if (selectedTable && party > selectedTable.capacity && !staffOverride) {
        setError(t('dashboard.capacityOverrideRequired'))
        return
      }
      if (modal === 'walkin' && !selectedTableId) {
        setError(t('reservations.noTable'))
        return
      }
      await createReservation({
        guestName: guestName.trim(),
        guestEmail: guestEmail.trim() || undefined,
        guestPhone: guestPhone.trim() || undefined,
        partySize: party,
        date,
        time,
        tableId: selectedTableId ? Number(selectedTableId) : undefined,
        status: modal === 'walkin' ? 'SEATED' : 'PENDING',
        notes: notes.trim() || undefined,
      })
      await Promise.all([onRefresh(), refreshWalkInAvailability()])
      setModal('')
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSaving(false)
    }
  }

  const actionLabel = modal === 'walkin' ? t('dashboard.seatWalkIn') : t('dashboard.bookGuest')

  return (
    <>
      <SectionTitle
        eyebrow={t('dashboard.eyebrow')}
        title={t('dashboard.title')}
        description={t('dashboard.description')}
        action={(
          <div className="section-title-actions">
            {modules.walkIn && (
              <span className="walk-in-ready-count" role={walkInAvailabilityError ? 'alert' : 'status'}>
                {walkInAvailabilityError
                  ? t('dashboard.walkInUnavailable')
                  : walkInReadyCount === null
                    ? t('dashboard.walkInChecking')
                    : t('dashboard.walkInReady').replace('{count}', String(walkInReadyCount))}
              </span>
            )}
            {modules.walkIn && (
              <button className="button button-secondary" type="button" onClick={() => openModal('walkin')}>
                <Users size={16} /> + {t('dashboard.walkIn')}
              </button>
            )}
            <button className="button button-primary" type="button" onClick={() => openModal('booking')}>
              <Plus size={16} /> + {t('dashboard.newBooking')}
            </button>
          </div>
        )}
      />

      <section className="live-shift-bar" aria-label="Live shift">
        <div className="shift-metric">
          <span className="eyebrow">{t('dashboard.covers')}</span>
          <strong>{covers} <small>{t('dashboard.guests')}</small></strong>
          <span>{tonight.length} {t('dashboard.activeBookings')}</span>
        </div>
        <div className="shift-arrival">
          <span className="eyebrow">{t('dashboard.nextArrival')}</span>
          {nextArrival ? (
            <div className="next-arrival-info">
              <span className="arrival-time">{nextArrival.time}</span>
              <strong>{nextArrival.guestName}</strong>
              <span>{nextArrival.partySize} {t('dashboard.guests')} · {nextArrival.table?.name || t('dashboard.table') + ' —'}</span>
            </div>
          ) : <strong className="no-arrival">{t('dashboard.noArrivals')}</strong>}
        </div>
        <div className="shift-date">
          <CalendarDays size={18} />
          <span>{now.toLocaleDateString(language === 'fi' ? 'fi-FI' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}</span>
        </div>
      </section>

      <Panel
        title={t('dashboard.reservations')}
        label={`${tonight.length} ${t('dashboard.activeBookings')}`}
        action={(
          <button className="text-button" type="button" onClick={() => navigate('/reservations')}>
            {t('nav.reservations')} <ArrowRight size={14} />
          </button>
        )}
      >
        {tonight.length === 0 ? (
          <div className="empty-state">{t('dashboard.noReservations')}</div>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t('dashboard.guest')}</th>
                  <th>{t('common.time')}</th>
                  <th>{t('reservations.party')}</th>
                  <th>{t('dashboard.table')}</th>
                  <th>{t('common.status')}</th>
                </tr>
              </thead>
              <tbody>
                {tonight.map((reservation) => (
                  <tr key={reservation.id}>
                    <td>
                      <div className="guest-cell">
                        <span className="guest-avatar">{reservation.guestName?.charAt(0) || '?'}</span>
                        <div>
                          <strong>{reservation.guestName}</strong>
                          <span>{reservation.guestEmail || reservation.guestPhone || '—'}</span>
                        </div>
                      </div>
                    </td>
                    <td>{reservation.time}</td>
                    <td>{reservation.partySize}</td>
                    <td><span className="table-name-badge">{reservation.table?.name || '—'}</span></td>
                    <td><StatusBadge status={reservation.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {modal && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget && !saving) setModal('')
        }}>
          <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="booking-modal-title">
            <div className="modal-heading">
              <div>
                <span className="eyebrow">{modal === 'walkin' ? t('dashboard.walkIn') : t('dashboard.newBooking')}</span>
                <h2 id="booking-modal-title">{modal === 'walkin' ? t('dashboard.seatWalkIn') : t('dashboard.bookGuest')}</h2>
              </div>
              <button className="icon-button" type="button" onClick={() => setModal('')} aria-label={t('common.cancel')}>×</button>
            </div>
            <form className="form-grid modal-form" onSubmit={submitBooking}>
              <label className="field">
                <span>{t('form.guestName')}</span>
                <input required autoFocus value={guestName} onChange={(event) => setGuestName(event.target.value)} />
              </label>
              {modal === 'booking' && (
                <>
                  <label className="field">
                    <span>{t('form.email')}</span>
                    <input type="email" value={guestEmail} onChange={(event) => setGuestEmail(event.target.value)} />
                  </label>
                  <label className="field">
                    <span>{t('form.phone')}</span>
                    <input type="tel" value={guestPhone} onChange={(event) => setGuestPhone(event.target.value)} />
                  </label>
                </>
              )}
              <label className="field">
                <span>{t('form.partySize')}</span>
                <input type="number" min="1" max="20" required value={partySize} onChange={(event) => setPartySize(event.target.value)} />
              </label>
              <label className="staff-override-toggle field-wide">
                <input
                  type="checkbox"
                  checked={staffOverride}
                  onChange={(event) => setStaffOverride(event.target.checked)}
                />
                <span>
                  <strong>{t('dashboard.staffOverride')}</strong>
                  <small>{t('dashboard.staffOverrideHelp')}</small>
                </span>
              </label>
              <label className="field">
                <span>{t('form.date')}</span>
                <input type="date" required value={date} onChange={(event) => setDate(event.target.value)} />
              </label>
              <label className="field">
                <span>{t('form.time')}</span>
                <input type="time" required value={time} onChange={(event) => setTime(event.target.value)} />
              </label>
              <label className="field field-wide">
                <span>{t('form.table')}</span>
                <select value={selectedTableId} onChange={(event) => setTableId(event.target.value)} required={modal === 'walkin'}>
                  <option value="">{t('floor.selectTable')}</option>
                  {walkInTables.map((table) => (
                    <option key={table.id} value={table.id}>{table.name} · {table.capacity} {t('floor.seats')} · {table.zone}</option>
                  ))}
                </select>
              </label>
              <label className="field field-wide">
                <span>{t('form.notes')}</span>
                <textarea rows="2" value={notes} onChange={(event) => setNotes(event.target.value)} />
              </label>
              {error && <div className="form-error field-wide" role="alert">{error}</div>}
              <div className="form-actions field-wide">
                <button className="button button-secondary" type="button" disabled={saving} onClick={() => setModal('')}>{t('common.cancel')}</button>
                <button className="button button-primary" type="submit" disabled={saving || (modal === 'walkin' && !selectedTableId)}>
                  {saving ? t('common.saving') : actionLabel}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </>
  )
}
