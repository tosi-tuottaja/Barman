import { useState } from 'react'
import { Check, Moon, Sun, Leaf } from 'lucide-react'
import { createEvent, createMenuItem, createReservation, createTable, getEvents, getMenu, getReservations, getTables, updateVenue } from '../../api'
import Panel from '../../components/Panel'
import SectionTitle from '../../components/SectionTitle'
import { useLanguage } from '../../context/useLanguage'

const themeOptions = [
  { id: 'slate-amber', key: 'settings.themeSlate', icon: Moon, swatches: ['#13161A', '#1A1E24', '#F59E0B'] },
  { id: 'light-nordic', key: 'settings.themeNordic', icon: Sun, swatches: ['#F8FAFC', '#FFFFFF', '#245C47'] },
  { id: 'midnight-emerald', key: 'settings.themeEmerald', icon: Leaf, swatches: ['#0D1110', '#141A18', '#10B981'] },
]

const demoTables = [
  { name: 'T-01', capacity: 2, zone: 'Main Floor' },
  { name: 'T-02', capacity: 2, zone: 'Main Floor' },
  { name: 'T-03', capacity: 4, zone: 'Main Floor' },
  { name: 'T-04', capacity: 4, zone: 'Main Floor' },
  { name: 'T-05', capacity: 6, zone: 'Terrace' },
  { name: 'T-06', capacity: 2, zone: 'Bar' },
  { name: 'T-07', capacity: 4, zone: 'Bar' },
  { name: 'T-08', capacity: 6, zone: 'Terrace' },
]

const demoMenuItems = [
  { name: 'Old Fashioned', category: 'Cocktails', description: 'Bourbon, bitters, sugar, orange.', price: 13.5 },
  { name: 'Espresso Martini', category: 'Cocktails', description: 'Vodka, coffee liqueur, fresh espresso.', price: 11 },
  { name: 'Gin & Tonic', category: 'Cocktails', description: 'Finnish gin, tonic, seasonal citrus.', price: 6.5 },
  { name: 'Truffle Fries', category: 'Food', description: 'Crispy fries, parmesan, truffle aioli.', price: 9.5 },
]

const demoBookings = [
  { guestName: 'Mika Korhonen', partySize: 2, time: '18:00', status: 'PENDING' },
  { guestName: 'Aino Virtanen', partySize: 4, time: '19:30', status: 'CONFIRMED' },
  { guestName: 'Oliver Jensen', partySize: 3, time: '21:00', status: 'SEATED' },
]

function localDate(date = new Date()) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function dateOffset(days) {
  const date = new Date()
  date.setDate(date.getDate() + days)
  return localDate(date)
}

function timeInMinutes(time) {
  const [hours, minutes] = time.split(':').map(Number)
  return hours * 60 + minutes
}

export default function SettingsPage({ venue, onVenueChange, theme, onThemeChange, modules, onModulesChange, onRefresh }) {
  const { language, setLanguage, t } = useLanguage()
  const [form, setForm] = useState(() => ({
    name: venue.name || '',
    slug: venue.slug || '',
    address: venue.address || '',
    openingHours: venue.openingHours || '',
  }))
  const [moduleDraft, setModuleDraft] = useState(modules)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [toast, setToast] = useState('')
  const [demoLoading, setDemoLoading] = useState(false)
  const [demoError, setDemoError] = useState('')
  const [demoMessage, setDemoMessage] = useState('')

  function changeField(field, value) {
    setForm((current) => ({ ...current, [field]: value }))
  }

  function changeModule(field, value) {
    setModuleDraft((current) => ({ ...current, [field]: value }))
  }

  async function saveSettings(event) {
    event.preventDefault()
    setSaving(true)
    setError('')
    setToast('')
    try {
      const { venue: updated } = await updateVenue({
        name: form.name.trim(),
        slug: form.slug.trim(),
        address: form.address.trim(),
        openingHours: form.openingHours.trim(),
      })
      onVenueChange(updated)
      onModulesChange(moduleDraft)
      setToast(t('settings.saved'))
      window.setTimeout(() => setToast(''), 3500)
    } catch (requestError) {
      setError(`${t('settings.saveFailed')} ${requestError.message}`)
    } finally {
      setSaving(false)
    }
  }

  async function populateDemoData() {
    setDemoLoading(true)
    setDemoError('')
    setDemoMessage('')
    try {
      const [tableResult, menuResult, eventResult, reservationResult] = await Promise.all([
        getTables(),
        getMenu(),
        getEvents(),
        getReservations(),
      ])
      const tables = [...tableResult.tables]
      for (const table of demoTables) {
        if (tables.some((existing) => existing.name === table.name)) continue
        const result = await createTable(table)
        tables.push(result.table)
      }

      for (const item of demoMenuItems) {
        if (menuResult.menuItems.some((existing) => existing.name === item.name)) continue
        await createMenuItem(item)
      }

      const demoEvents = [
        { title: 'Velvet Sessions: Live Jazz', date: dateOffset(7), time: '20:00', description: 'A late-night set from Helsinki jazz musicians.', published: true },
        { title: 'Summer Terrace Opening', date: dateOffset(14), time: '18:00', description: 'Seasonal cocktails and music on the terrace.', published: true },
      ]
      for (const event of demoEvents) {
        if (eventResult.events.some((existing) => existing.title === event.title)) continue
        await createEvent(event)
      }

      const today = localDate()
      const usedTableIds = new Set()
      for (const booking of demoBookings) {
        if (reservationResult.reservations.some((existing) => existing.date === today && existing.guestName === booking.guestName)) continue
        const bookingStart = timeInMinutes(booking.time)
        const table = tables
          .filter((candidate) => (
            candidate.capacity >= booking.partySize
            && candidate.status === 'AVAILABLE'
            && !usedTableIds.has(candidate.id)
            && !(candidate.reservations || []).some((reservation) => (
              reservation.date === today
              && ['PENDING', 'CONFIRMED', 'SEATED'].includes(reservation.status)
              && Math.abs(bookingStart - timeInMinutes(reservation.time)) < 120
            ))
          ))
          .sort((a, b) => a.capacity - b.capacity || a.name.localeCompare(b.name))[0]
        if (!table) throw new Error(t('demo.noTable'))
        await createReservation({
          ...booking,
          date: today,
          tableId: table.id,
          notes: booking.status === 'SEATED' ? 'VIP guest' : undefined,
        })
        usedTableIds.add(table.id)
      }

      await onRefresh()
      setDemoMessage(t('demo.loaded'))
    } catch (requestError) {
      setDemoError(requestError.message)
      try {
        await onRefresh()
      } catch (refreshError) {
        setDemoError(`${requestError.message} ${refreshError.message}`)
      }
    } finally {
      setDemoLoading(false)
    }
  }

  const publicPath = `/v/${form.slug.trim() || venue.slug}`

  return (
    <>
      <SectionTitle
        eyebrow={t('settings.eyebrow')}
        title={t('settings.title')}
        description={t('settings.description')}
      />

      <form onSubmit={saveSettings}>
        <Panel title={t('settings.identity')} label="VENUE / PROFILE">
          <div className="settings-form-grid">
            <label className="field">
              <span>{t('settings.venueName')}</span>
              <input required maxLength="120" value={form.name} onChange={(event) => changeField('name', event.target.value)} />
            </label>
            <label className="field">
              <span>{t('settings.slug')}</span>
              <input required maxLength="120" value={form.slug} onChange={(event) => changeField('slug', event.target.value)} />
              <a className="public-slug-link" href={publicPath} target="_blank" rel="noreferrer">{window.location.origin}{publicPath}</a>
            </label>
            <label className="field">
              <span>{t('settings.address')}</span>
              <input maxLength="300" value={form.address} onChange={(event) => changeField('address', event.target.value)} />
            </label>
            <label className="field">
              <span>{t('settings.openingHours')}</span>
              <input maxLength="300" value={form.openingHours} onChange={(event) => changeField('openingHours', event.target.value)} />
            </label>
          </div>
        </Panel>

        <div className="settings-columns">
          <Panel title={t('settings.appearance')} label={t('theme.choose')}>
            <div className="theme-choice-grid">
              {themeOptions.map(({ id, key, icon: Icon, swatches }) => (
                <button
                  type="button"
                  key={id}
                  className={`theme-choice ${theme === id ? 'selected' : ''}`}
                  aria-pressed={theme === id}
                  onClick={() => onThemeChange(id)}
                >
                  <span className="theme-preview-swatches" aria-hidden="true">
                    {swatches.map((color) => <i key={color} style={{ backgroundColor: color }} />)}
                  </span>
                  <span className="theme-choice-name"><Icon size={16} />{t(key)}</span>
                  {theme === id && <Check size={16} className="theme-choice-check" />}
                </button>
              ))}
            </div>
            <div className="language-choice">
              <span className="field-label">{t('settings.language')}</span>
              <div className="segmented-control">
                <button type="button" className={language === 'en' ? 'active' : ''} onClick={() => setLanguage('en')}>{t('settings.english')}</button>
                <button type="button" className={language === 'fi' ? 'active' : ''} onClick={() => setLanguage('fi')}>{t('settings.finnish')}</button>
              </div>
            </div>
          </Panel>

          <Panel title={t('settings.operations')} label="LOCAL PREFERENCES">
            <div className="module-setting-list">
              {[
                ['events', t('settings.eventsModule')],
                ['floorPlan', t('settings.floorPlanModule')],
                ['walkIn', t('settings.walkInButton')],
              ].map(([field, label]) => (
                <label className="module-setting" key={field}>
                  <span>{label}</span>
                  <input type="checkbox" checked={moduleDraft[field]} onChange={(event) => changeModule(field, event.target.checked)} />
                  <i aria-hidden="true" />
                </label>
              ))}
              <label className="field booking-duration-field">
                <span>{t('settings.bookingDuration')}</span>
                <select value={moduleDraft.bookingDuration} onChange={(event) => changeModule('bookingDuration', Number(event.target.value))}>
                  {[90, 120, 150].map((duration) => <option key={duration} value={duration}>{duration} min</option>)}
                </select>
              </label>
            </div>
          </Panel>
        </div>

        <Panel title={t('demo.title')} label={t('demo.label')}>
          <div className="demo-data-panel">
            <p>{t('demo.description')}</p>
            <button className="button button-secondary" type="button" disabled={demoLoading} onClick={populateDemoData}>
              {demoLoading ? t('demo.loading') : t('demo.button')}
            </button>
            {demoMessage && <span className="demo-data-success" role="status"><Check size={15} />{demoMessage}</span>}
            {demoError && <span className="form-error" role="alert">{demoError}</span>}
          </div>
        </Panel>

        {error && <div className="inline-error" role="alert">{error}</div>}
        {toast && <div className="settings-toast" role="status"><Check size={16} />{toast}</div>}
        <div className="settings-save-row">
          <button type="submit" className="button button-primary" disabled={saving}>
            {saving ? t('common.saving') : t('common.save')}
          </button>
        </div>
      </form>
    </>
  )
}
