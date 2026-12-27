import { useState } from 'react'
import { Eye, Pencil, Plus, Trash2, X } from 'lucide-react'
import { createEvent, deleteEvent, updateEvent } from '../../api'
import Panel from '../../components/Panel'
import SectionTitle from '../../components/SectionTitle'
import { useLanguage } from '../../context/useLanguage'

const emptyForm = { title: '', date: '', time: '21:00', description: '' }

export default function EventsPage({ events, onRefresh }) {
  const { t, language } = useLanguage()
  const [formOpen, setFormOpen] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [form, setForm] = useState(emptyForm)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  function openCreate() {
    setEditingId(null)
    setForm(emptyForm)
    setError('')
    setFormOpen(true)
  }

  function openEdit(item) {
    setEditingId(item.id)
    setForm({
      title: item.title,
      date: item.date,
      time: item.time,
      description: item.description || '',
    })
    setError('')
    setFormOpen(true)
  }

  function changeField(field, value) {
    setForm((current) => ({ ...current, [field]: value }))
  }

  async function saveEvent(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const data = {
        title: form.title.trim(),
        date: form.date,
        time: form.time,
        description: form.description.trim(),
      }
      if (editingId) await updateEvent(editingId, data)
      else await createEvent(data)
      await onRefresh()
      setFormOpen(false)
      setForm(emptyForm)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusy(false)
    }
  }

  async function togglePublished(item) {
    setBusy(true)
    setError('')
    try {
      await updateEvent(item.id, { published: !item.published })
      await onRefresh()
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusy(false)
    }
  }

  async function removeEvent(item) {
    setBusy(true)
    setError('')
    try {
      await deleteEvent(item.id)
      await onRefresh()
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <SectionTitle
        eyebrow="OPERATIONS / SCHEDULING"
        title={t('events.title')}
        description={t('events.description')}
        action={<button className="button button-primary" type="button" onClick={openCreate}><Plus size={16} />{t('events.add')}</button>}
      />

      {formOpen && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget && !busy) setFormOpen(false)
        }}>
          <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="event-form-title">
            <div className="modal-heading">
              <div><span className="eyebrow">{t('events.title')}</span><h2 id="event-form-title">{editingId ? t('common.edit') : t('events.add')}</h2></div>
              <button className="icon-button" type="button" onClick={() => setFormOpen(false)} aria-label={t('common.cancel')}><X size={18} /></button>
            </div>
            <form className="form-grid modal-form" onSubmit={saveEvent}>
              <label className="field field-wide"><span>{t('events.titleField')}</span><input required maxLength="150" value={form.title} onChange={(event) => changeField('title', event.target.value)} /></label>
              <label className="field"><span>{t('form.date')}</span><input required type="date" value={form.date} onChange={(event) => changeField('date', event.target.value)} /></label>
              <label className="field"><span>{t('form.time')}</span><input required type="time" value={form.time} onChange={(event) => changeField('time', event.target.value)} /></label>
              <label className="field field-wide"><span>{t('events.descriptionField')}</span><textarea rows="3" maxLength="2000" value={form.description} onChange={(event) => changeField('description', event.target.value)} /></label>
              {error && <div className="form-error field-wide" role="alert">{error}</div>}
              <div className="form-actions field-wide">
                <button className="button button-secondary" type="button" disabled={busy} onClick={() => setFormOpen(false)}>{t('common.cancel')}</button>
                <button className="button button-primary" type="submit" disabled={busy}>{busy ? t('common.saving') : t('common.save')}</button>
              </div>
            </form>
          </section>
        </div>
      )}

      {error && !formOpen && <div className="inline-error" role="alert">{error}</div>}
      <div className="event-management-list">
        {events.map((event) => (
          <article className="managed-event" key={event.id}>
            <div className="managed-event-date">
              <span>{new Date(`${event.date}T12:00:00`).toLocaleDateString(language === 'fi' ? 'fi-FI' : 'en-GB', { month: 'short' })}</span>
              <strong>{event.date.slice(-2)}</strong>
              <small>{event.time}</small>
            </div>
            <div className="managed-event-content">
              <div className="eyebrow">{event.date} · {event.time}</div>
              <h2>{event.title}</h2>
              <p>{event.description || '—'}</p>
              <span className={`event-publish-label ${event.published ? 'is-published' : ''}`}>{event.published ? t('events.published') : t('events.draft')}</span>
            </div>
            <div className="managed-event-actions">
              <button className="button button-secondary" type="button" disabled={busy} onClick={() => togglePublished(event)}>
                <Eye size={15} />{event.published ? t('events.unpublish') : t('events.publish')}
              </button>
              <button className="small-action" type="button" disabled={busy} onClick={() => openEdit(event)} aria-label={`${t('common.edit')}: ${event.title}`}><Pencil size={14} /></button>
              <button className="small-action cancel-action" type="button" disabled={busy} onClick={() => removeEvent(event)} aria-label={`${t('common.delete')}: ${event.title}`}><Trash2 size={14} /></button>
            </div>
          </article>
        ))}
        {events.length === 0 && <Panel title={t('events.empty')} label={t('events.title')}><div className="empty-state">{t('events.empty')}</div></Panel>}
      </div>
    </>
  )
}
