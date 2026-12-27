import { useMemo, useState } from 'react'
import { Armchair, Plus, Trash2, X } from 'lucide-react'
import { createReservation, createTable, deleteTable, updateReservation, updateTable } from '../../api'
import SectionTitle from '../../components/SectionTitle'
import StatusBadge from '../../components/StatusBadge'
import { useLanguage } from '../../context/useLanguage'

const zones = [
  { value: 'ALL', key: 'floor.zoneAll' },
  { value: 'Main Floor', key: 'floor.zoneMain' },
  { value: 'Bar', key: 'floor.zoneBar' },
  { value: 'Terrace', key: 'floor.zoneTerrace' },
]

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

export default function FloorPlan({ tables, onRefresh }) {
  const { t } = useLanguage()
  const [zone, setZone] = useState('ALL')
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

  const selectedTable = tables.find((table) => table.id === selectedId)
  const visibleTables = useMemo(() => tables
    .filter((table) => zone === 'ALL' || table.zone === zone)
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name)), [tables, zone])
  const activeReservations = selectedTable?.reservations || []
  const activeGuest = activeReservations.find((reservation) => reservation.status === 'SEATED')
    || activeReservations.find((reservation) => ['PENDING', 'CONFIRMED'].includes(reservation.status))

  function closeForms() {
    setShowAdd(false)
    setShowWalkIn(false)
    setError('')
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
      await onRefresh()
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
        setPartySize(Math.min(2, selectedTable.capacity))
        setNotes('')
        return
      }
      if (action === 'delete') {
        if (!window.confirm(`${t('floor.deleteTable')} ${selectedTable.name}?`)) return
        await deleteTable(selectedTable.id)
        await onRefresh()
        setSelectedId(null)
      } else if (action === 'available') {
        await Promise.all(activeReservations
          .filter((reservation) => reservation.status === 'SEATED')
          .map((reservation) => updateReservation(reservation.id, { status: 'COMPLETED' })))
        await updateTable(selectedTable.id, { status: 'AVAILABLE' })
        await onRefresh()
      } else if (action === 'occupy') {
        await updateTable(selectedTable.id, { status: 'OCCUPIED' })
        await onRefresh()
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
    setBusy(true)
    setError('')
    try {
      await createReservation({
        guestName: guestName.trim(),
        partySize: Number(partySize),
        date: localDate(),
        time: localTime(),
        tableId: selectedTable.id,
        status: 'SEATED',
        notes: notes.trim() || undefined,
      })
      await onRefresh()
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
        {zones.map((item) => (
          <button
            type="button"
            role="tab"
            aria-selected={zone === item.value}
            className={`zone-tab ${zone === item.value ? 'active' : ''}`}
            key={item.value}
            onClick={() => setZone(item.value)}
          >
            {t(item.key)}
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
                onClick={() => { setSelectedId(table.id); setError('') }}
              >
                <div className="live-table-card-top">
                  <Armchair size={19} />
                  <StatusBadge status={table.status} />
                </div>
                <strong className="live-table-name">{table.name}</strong>
                <span>{table.capacity} {t('floor.seats')} · {table.zone}</span>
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
                <span className="eyebrow">{selectedTable.zone}</span>
                <h2 id="table-drawer-title">{selectedTable.name}</h2>
              </div>
              <button className="icon-button" type="button" onClick={() => setSelectedId(null)} aria-label={t('common.cancel')}><X size={18} /></button>
            </div>
            <div className="drawer-content">
              <div className="drawer-table-summary">
                <StatusBadge status={selectedTable.status} />
                <span>{selectedTable.capacity} {t('floor.seats')}</span>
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
                  <Plus size={15} /> {t('floor.seatWalkIn')}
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

      {showWalkIn && selectedTable && (
        <div className="modal-backdrop nested-modal" role="presentation">
          <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="walkin-table-title">
            <div className="modal-heading">
              <div><span className="eyebrow">{selectedTable.name}</span><h2 id="walkin-table-title">{t('floor.seatWalkIn')}</h2></div>
              <button className="icon-button" type="button" onClick={() => setShowWalkIn(false)} aria-label={t('common.cancel')}><X size={18} /></button>
            </div>
            <form className="form-grid modal-form" onSubmit={submitWalkIn}>
              <label className="field field-wide"><span>{t('form.guestName')}</span><input required autoFocus value={guestName} onChange={(event) => setGuestName(event.target.value)} /></label>
              <label className="field"><span>{t('form.partySize')}</span><input required type="number" min="1" max={selectedTable.capacity} value={partySize} onChange={(event) => setPartySize(event.target.value)} /></label>
              <label className="field field-wide"><span>{t('form.notes')}</span><textarea rows="2" value={notes} onChange={(event) => setNotes(event.target.value)} /></label>
              {error && <div className="form-error field-wide" role="alert">{error}</div>}
              <div className="form-actions field-wide">
                <button className="button button-secondary" type="button" disabled={busy} onClick={() => setShowWalkIn(false)}>{t('common.cancel')}</button>
                <button className="button button-primary" type="submit" disabled={busy}>{busy ? t('common.saving') : t('floor.seatWalkIn')}</button>
              </div>
            </form>
          </section>
        </div>
      )}
    </>
  )
}
