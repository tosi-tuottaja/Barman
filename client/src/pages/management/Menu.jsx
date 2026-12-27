import { useState } from 'react'
import { Pencil, Plus, Trash2, Wine, X } from 'lucide-react'
import { createMenuItem, deleteMenuItem, updateMenuItem } from '../../api'
import Panel from '../../components/Panel'
import SectionTitle from '../../components/SectionTitle'
import { useLanguage } from '../../context/useLanguage'
import { formatPrice } from '../../utils/formatPrice'

const emptyForm = { name: '', category: 'Cocktails', description: '', price: '' }

export default function MenuPage({ menu, onRefresh }) {
  const { t } = useLanguage()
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
      name: item.name,
      category: item.category,
      description: item.description || '',
      price: String(item.price ?? item.priceCents / 100),
    })
    setError('')
    setFormOpen(true)
  }

  function changeField(field, value) {
    setForm((current) => ({ ...current, [field]: value }))
  }

  async function saveItem(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    const data = {
      name: form.name.trim(),
      category: form.category,
      description: form.description.trim(),
      price: Number(form.price),
    }
    try {
      if (editingId) await updateMenuItem(editingId, data)
      else await createMenuItem(data)
      await onRefresh()
      setFormOpen(false)
      setForm(emptyForm)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusy(false)
    }
  }

  async function toggleAvailability(item) {
    setBusy(true)
    setError('')
    try {
      await updateMenuItem(item.id, { available: !item.available })
      await onRefresh()
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusy(false)
    }
  }

  async function removeItem(item) {
    setBusy(true)
    setError('')
    try {
      await deleteMenuItem(item.id)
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
        eyebrow="OPERATIONS / CATALOGUE"
        title={t('menu.title')}
        description={t('menu.description')}
        action={<button className="button button-primary" type="button" onClick={openCreate}><Plus size={16} />{t('menu.add')}</button>}
      />

      {formOpen && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget && !busy) setFormOpen(false)
        }}>
          <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="menu-form-title">
            <div className="modal-heading">
              <div><span className="eyebrow">{t('menu.title')}</span><h2 id="menu-form-title">{editingId ? t('common.edit') : t('menu.add')}</h2></div>
              <button className="icon-button" type="button" onClick={() => setFormOpen(false)} aria-label={t('common.cancel')}><X size={18} /></button>
            </div>
            <form className="form-grid modal-form" onSubmit={saveItem}>
              <label className="field"><span>{t('menu.itemName')}</span><input required maxLength="100" value={form.name} onChange={(event) => changeField('name', event.target.value)} /></label>
              <label className="field"><span>{t('menu.category')}</span>
                <select value={form.category} onChange={(event) => changeField('category', event.target.value)}>
                  <option>Cocktails</option><option>Beer</option><option>Wine</option><option>Non-alcoholic</option><option>Food</option>
                </select>
              </label>
              <label className="field"><span>{t('menu.price')}</span><input required type="number" min="0" step="0.01" value={form.price} onChange={(event) => changeField('price', event.target.value)} /></label>
              <label className="field field-wide"><span>{t('menu.descriptionField')}</span><textarea rows="2" maxLength="1000" value={form.description} onChange={(event) => changeField('description', event.target.value)} /></label>
              {error && <div className="form-error field-wide" role="alert">{error}</div>}
              <div className="form-actions field-wide">
                <button className="button button-secondary" type="button" disabled={busy} onClick={() => setFormOpen(false)}>{t('common.cancel')}</button>
                <button className="button button-primary" type="submit" disabled={busy}>{busy ? t('common.saving') : editingId ? t('common.save') : t('menu.add')}</button>
              </div>
            </form>
          </section>
        </div>
      )}

      <Panel title={t('menu.title')} label={`${menu.length} ITEMS`}>
        {error && !formOpen && <div className="inline-error" role="alert">{error}</div>}
        <div className="table-scroll">
          <table className="data-table">
            <thead><tr><th>{t('menu.itemName')}</th><th>{t('menu.category')}</th><th>{t('menu.price')}</th><th>{t('menu.availability')}</th><th>{t('common.actions')}</th></tr></thead>
            <tbody>
              {menu.map((item) => (
                <tr key={item.id}>
                  <td><div className="menu-item-cell"><span className="menu-item-icon"><Wine size={18} /></span><div><strong>{item.name}</strong><span>{item.description || '—'}</span></div></div></td>
                  <td>{item.category}</td>
                  <td className="price-cell">{formatPrice(item.price ?? item.priceCents / 100)}</td>
                  <td>
                    <button className={`availability-toggle ${item.available ? 'is-available' : ''}`} type="button" disabled={busy} onClick={() => toggleAvailability(item)}>
                      <span />{item.available ? t('menu.available') : t('menu.unavailable')}
                    </button>
                  </td>
                  <td><div className="row-actions">
                    <button className="small-action" type="button" disabled={busy} onClick={() => openEdit(item)} aria-label={`${t('common.edit')}: ${item.name}`}><Pencil size={14} /></button>
                    <button className="small-action cancel-action" type="button" disabled={busy} onClick={() => removeItem(item)} aria-label={`${t('common.delete')}: ${item.name}`}><Trash2 size={14} /></button>
                  </div></td>
                </tr>
              ))}
              {menu.length === 0 && <tr><td colSpan="5"><div className="empty-state">{t('menu.empty')}</div></td></tr>}
            </tbody>
          </table>
        </div>
      </Panel>
    </>
  )
}
