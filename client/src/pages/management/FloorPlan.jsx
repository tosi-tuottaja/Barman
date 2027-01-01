import { useState } from 'react'
import { Armchair, Plus, Trash2, X } from 'lucide-react'
import { createReservation, createTable, deleteTable, updateReservation, updateTable } from '../../api'
import SectionTitle from '../../components/SectionTitle'
import StatusBadge from '../../components/StatusBadge'
import { useLanguage } from '../../context/useLanguage'

function localDate(date = new Date()) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function localTime() {
  const date = new Date()
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

function minutesFromTime(time) {
  const [hours, minutes] = String(time || '').split(':').map(Number)
  return hours * 60 + minutes
}

export default function FloorPlan({
  tables,
  rooms = [],
  reservations = [],
  onRefresh,
  modules,
  refreshWalkInAvailability,
}) {
  const { t } = useLanguage()
  const [roomFilter, setRoomFilter] = useState('ALL')
  const [selectedId, setSelectedId] = useState(null)
  const [showAdd, setShowAdd] = useState(false)
  const [showWalkIn, setShowWalkIn] = useState(false)
  const [tableName, setTableName] = useState('')
  const [capacity, setCapacity] = useState(2)
  const [tableZone, setTableZone] = useState('Main Floor')
  const [guestName, setGuestName] = useState('')
  const [partySize, setPartySize] = useState(2)
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const activeRooms = rooms.filter((room) => !room.archivedAt)
  const selectedTable = tables.find((table) => String(table.id) === String(selectedId))
  const activeRoomForTable = (table) => {
    const assignedRoom = activeRooms.find((room) => (
      String(room.id) === String(table.roomId ?? table.room?.id)
    ))
    if (assignedRoom) return assignedRoom

    const defaultRoom = activeRooms.find((room) => room.isDefault)
    if (table.roomId === null || table.roomId === undefined) {
      if (defaultRoom && ['Main Floor', 'Main Hall', 'Pääsali'].includes(table.zone)) return defaultRoom
    }
    return undefined
  }
  const legacyAreaForTable = (table) => (
    (table.room && !table.room.archivedAt ? table.room.name : null)
    || table.zone
    || t('floor.zoneOther')
  )
  const legacyAreas = [...new Set(tables
    .filter((table) => !activeRoomForTable(table))
    .map(legacyAreaForTable))]
    .filter((area) => !activeRooms.some((room) => room.name === area))
  const filterTabs = [
    { value: 'ALL', label: t('floor.zoneAll') },
    ...activeRooms.map((room) => ({ value: `room:${room.id}`, label: room.name })),
    ...legacyAreas.map((area) => ({ value: `legacy:${area}`, label: area })),
  ]
  const visibleTables = tables
    .filter((table) => {
      if (roomFilter === 'ALL') return true
      const activeRoom = activeRoomForTable(table)
      const legacyArea = legacyAreaForTable(table)
      if (roomFilter.startsWith('room:')) {
        const roomId = roomFilter.slice('room:'.length)
        const room = activeRooms.find((item) => String(item.id) === roomId)
        return room && (String(activeRoom?.id) === roomId || (!activeRoom && legacyArea === room.name))
      }
      return !activeRoom && `legacy:${legacyArea}` === roomFilter
    })
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name))
  const todayReservations = selectedTable
    ? reservations.filter((reservation) => (
      String(reservation.tableId) === String(selectedTable.id)
      && reservation.date === localDate()
      && ['PENDING', 'CONFIRMED', 'SEATED', 'COMPLETED'].includes(reservation.status)
    ))
    : []
  const activeReservations = todayReservations.filter((reservation) => (
    ['PENDING', 'CONFIRMED', 'SEATED'].includes(reservation.status)
  ))
  const activeGuest = activeReservations.find((reservation) => reservation.status === 'SEATED')
    || activeReservations.find((reservation) => ['PENDING', 'CONFIRMED'].includes(reservation.status))
  const bookingDuration = modules?.bookingDuration || 120

  function closeForms() {
    setShowAdd(false)
    setShowWalkIn(false)
    setSelectedId(null)
    setError('')
  }

  async function refreshAfterEdit() {
    await Promise.all([onRefresh(), refreshWalkInAvailability()])
  }

  async function submitTable(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const { table } = await createTable({
        name: tableName.trim(),
        capacity: Number(capacity),
        zone: tableZone,
      })
      await refreshAfterEdit()
      setSelectedId(table.id)
      setShowAdd(false)
      setTableName('')
      setCapacity(2)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusy(false)
    }
  }

  async function runTableAction(action) {
    if (!selectedTable) return
    setBusy(true)
    setError('')
    try {
      if (action === 'walkin') {
        setShowWalkIn(true)
        setGuestName('')
        setPartySize(Math.min(2, selectedTable.capacity, 20))
        setNotes('')
        return
      }
      if (action === 'delete') {
        if (!window.confirm(`${t('floor.deleteTable')} ${selectedTable.name}?`)) return
        await deleteTable(selectedTable.id)
        await refreshAfterEdit()
        setSelectedId(null)
      } else if (action === 'available') {
        await Promise.all(activeReservations
          .filter((reservation) => reservation.status === 'SEATED')
          .map((reservation) => updateReservation(reservation.id, { status: 'COMPLETED' })))
        await updateTable(selectedTable.id, { status: 'AVAILABLE' })
        await refreshAfterEdit()
      } else if (action === 'occupy') {
        await updateTable(selectedTable.id, { status: 'OCCUPIED' })
        await refreshAfterEdit()
      } else {
        return
      }
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusy(false)
    }
  }

  async function submitWalkIn(event) {
    event.preventDefault()
    if (!selectedTable) return
    setError('')
    const party = Number(partySize)
    if (!Number.isInteger(party) || party < 1 || party > Math.min(20, selectedTable.capacity)) {
      setError(t('floor.partySizeRange')
        .replace('{min}', '1')
        .replace('{max}', String(Math.min(20, selectedTable.capacity))))
      return
    }

    setBusy(true)
    try {
      await createReservation({
        guestName: guestName.trim(),
        partySize: party,
        date: localDate(),
        time: localTime(),
        tableId: selectedTable.id,
        status: 'SEATED',
        notes: notes.trim() || undefined,
      })
      await refreshAfterEdit()
      setShowWalkIn(false)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <SectionTitle
        eyebrow={t('floor.eyebrow')}
        title={t('floor.title')}
        description={t('floor.description')}
        action={(
          <button className="button button-primary" type="button" onClick={() => { setShowAdd(true); setError('') }}>
            <Plus size={16} /> {t('floor.addTable')}
          </button>
        )}
      />

      <div className="zone-toolbar" role="tablist" aria-label={t('floor.zones')}>
        {filterTabs.map((item) => (
          <button
            type="button"
            role="tab"
            aria-selected={roomFilter === item.value}
            className={`zone-tab ${roomFilter === item.value ? 'active' : ''}`}
            key={item.value}
            onClick={() => setRoomFilter(item.value)}
          >
            {item.label}
          </button>
        ))}
        <span className="zone-table-count">{visibleTables.length} {t('floor.title')}</span>
      </div>

      {visibleTables.length ? (
        <div className="live-floor-grid">
          {visibleTables.map((table) => {
            const bookings = table.reservations || []
            const guest = bookings.find((reservation) => reservation.status === 'SEATED')
              || bookings.find((reservation) => ['PENDING', 'CONFIRMED'].includes(reservation.status))
            return (
              <button
                type="button"
                key={table.id}
                className={`live-table-card table-${table.status.toLowerCase()}`}
                onClick={() => { setSelectedId(table.id); setShowWalkIn(false); setError('') }}
              >
                <div className="live-table-card-top">
                  <Armchair size={19} />
                  <StatusBadge status={table.status} />
                </div>
                <strong className="live-table-name">{table.name}</strong>
                <span>{table.capacity} {t('floor.seats')} · {activeRoomForTable(table)?.name || legacyAreaForTable(table)}</span>
                {guest ? (
                  <small className="live-table-guest">{guest.guestName} · {guest.time}</small>
                ) : <small className="live-table-guest muted">{t('floor.noGuest')}</small>}
              </button>
            )
          })}
        </div>
      ) : (
        <div className="empty-floor-state">
          <Armchair size={25} />
          <p>{t('floor.noGuest')}</p>
        </div>
      )}

      {selectedTable && (
        <div className="drawer-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget && !busy) setSelectedId(null)
        }}>
          <aside className="detail-drawer" role="dialog" aria-modal="true" aria-labelledby="table-drawer-title">
            <div className="drawer-header">
              <div>
                <span className="eyebrow">{activeRoomForTable(selectedTable)?.name || legacyAreaForTable(selectedTable)}</span>
                <h2 id="table-drawer-title">{selectedTable.name}</h2>
              </div>
              <button className="icon-button" type="button" onClick={closeForms} aria-label={t('common.cancel')}><X size={18} /></button>
            </div>
            <div className="drawer-content">
              <div className="drawer-table-summary">
                <StatusBadge status={selectedTable.status} />
                <span>{selectedTable.capacity} {t('floor.seats')}</span>
              </div>
              <h3>{t('floor.dayTimeline')}</h3>
              <div className="table-day-timeline" aria-label={t('floor.dayTimeline')}>
                <div className="timeline-scale">
                  {[0, 6, 12, 18, 24].map((hour) => (
                    <span key={hour} style={{ left: `${hour / 24 * 100}%` }}>
                      {String(hour).padStart(2, '0')}:00
                    </span>
                  ))}
                </div>
                <div className="timeline-track">
                  {todayReservations.map((reservation) => {
                    const start = minutesFromTime(reservation.time)
                    if (!Number.isFinite(start) || start < 0 || start >= 1440) return null
                    const left = start / 1440 * 100
                    const width = Math.min(bookingDuration / 1440 * 100, 100 - left)
                    return (
                      <div
                        key={reservation.id}
                        className={`timeline-block timeline-${reservation.status.toLowerCase()}`}
                        style={{ left: `${left}%`, width: `${width}%` }}
                        title={`${reservation.time} · ${reservation.guestName} · ${reservation.status}`}
                      >
                        <span>{reservation.time} · {reservation.guestName}</span>
                      </div>
                    )
                  })}
                </div>
              </div>
              <h3>{t('floor.activeGuest')}</h3>
              {activeGuest ? (
                <div className="drawer-reservation">
                  <strong>{activeGuest.guestName}</strong>
                  <span>{activeGuest.partySize} {t('dashboard.guests')} · {activeGuest.time}</span>
                  {activeGuest.notes && <small>{activeGuest.notes}</small>}
                </div>
              ) : <p className="muted-note">{t('floor.noGuest')}</p>}
              <div className="drawer-actions">
                <button className="button button-primary" type="button" disabled={busy || selectedTable.status !== 'AVAILABLE'} onClick={() => runTableAction('walkin')}>
                  <Plus size={15} /> {t('floor.seatWalkInNow')}
                </button>
                <button className="button button-secondary" type="button" disabled={busy || selectedTable.status === 'OCCUPIED'} onClick={() => runTableAction('occupy')}>
                  {t('floor.markOccupied')}
                </button>
                <button className="button button-secondary" type="button" disabled={busy || selectedTable.status === 'AVAILABLE'} onClick={() => runTableAction('available')}>
                  {t('floor.markAvailable')}
                </button>
                <button className="button button-danger" type="button" disabled={busy} onClick={() => runTableAction('delete')}>
                  <Trash2 size={15} /> {t('floor.deleteTable')}
                </button>
              </div>
              {showWalkIn && (
                <form className="form-grid drawer-walk-in-form" onSubmit={submitWalkIn}>
                  <label className="field field-wide">
                    <span>{t('form.guestName')}</span>
                    <input required autoFocus value={guestName} onChange={(event) => setGuestName(event.target.value)} />
                  </label>
                  <label className="field field-wide">
                    <span>{t('form.partySize')}</span>
                    <input
                      required
                      type="number"
                      min="1"
                      max={Math.min(20, selectedTable.capacity)}
                      value={partySize}
                      onChange={(event) => setPartySize(event.target.value)}
                    />
                  </label>
                  <label className="field field-wide">
                    <span>{t('form.notes')}</span>
                    <textarea rows="2" value={notes} onChange={(event) => setNotes(event.target.value)} />
                  </label>
                  {error && <div className="form-error field-wide" role="alert">{error}</div>}
                  <div className="form-actions field-wide">
                    <button className="button button-secondary" type="button" disabled={busy} onClick={() => setShowWalkIn(false)}>{t('common.cancel')}</button>
                    <button className="button button-primary" type="submit" disabled={busy}>{busy ? t('common.saving') : t('floor.seatWalkInNow')}</button>
                  </div>
                </form>
              )}
              {error && !showWalkIn && <div className="form-error" role="alert">{error}</div>}
            </div>
          </aside>
        </div>
      )}

      {showAdd && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget && !busy) closeForms()
        }}>
          <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="add-table-title">
            <div className="modal-heading">
              <div><span className="eyebrow">{t('floor.title')}</span><h2 id="add-table-title">{t('floor.addTable')}</h2></div>
              <button className="icon-button" type="button" onClick={closeForms} aria-label={t('common.cancel')}><X size={18} /></button>
            </div>
            <form className="form-grid modal-form" onSubmit={submitTable}>
              <label className="field"><span>{t('floor.tableName')}</span><input required maxLength="30" value={tableName} onChange={(event) => setTableName(event.target.value)} placeholder="T-09" /></label>
              <label className="field"><span>{t('form.capacity')}</span><input required type="number" min="1" max="30" value={capacity} onChange={(event) => setCapacity(event.target.value)} /></label>
              <label className="field field-wide"><span>{t('form.zone')}</span>
                <select value={tableZone} onChange={(event) => setTableZone(event.target.value)}>
                  <option value="Main Floor">{t('floor.zoneMain')}</option>
                  <option value="Bar">{t('floor.zoneBar')}</option>
                  <option value="Terrace">{t('floor.zoneTerrace')}</option>
                </select>
              </label>
              {error && <div className="form-error field-wide" role="alert">{error}</div>}
              <div className="form-actions field-wide">
                <button className="button button-secondary" type="button" disabled={busy} onClick={closeForms}>{t('common.cancel')}</button>
                <button className="button button-primary" type="submit" disabled={busy}>{busy ? t('common.saving') : t('floor.addTable')}</button>
              </div>
            </form>
          </section>
        </div>
      )}

    </>
  )
}
