import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, ArrowDown, ArrowUp, BookOpen, Check, Copy, ExternalLink, Eye, ImagePlus, Save, X } from 'lucide-react'
import { updateVenue } from '../../api'
import Panel from '../../components/Panel'
import SectionTitle from '../../components/SectionTitle'
import { useLanguage } from '../../context/useLanguage'
import { formatPrice } from '../../utils/formatPrice'
import { getContrastTextColor } from '../../utils/getContrastTextColor'

const defaultSections = [
  { id: 'hero', label: 'Hero', enabled: true },
  { id: 'menu', label: 'Menu', enabled: true },
  { id: 'events', label: 'Events', enabled: true },
  { id: 'hours', label: 'Hours & Location', enabled: true },
]

async function imageFileToDataUrl(file) {
  if (!file.type.startsWith('image/')) throw new Error('Choose an image file.')
  if (file.size > 10 * 1024 * 1024) throw new Error('Choose an image smaller than 10 MB.')

  const image = await createImageBitmap(file)
  const maxDimension = 1400
  let scale = Math.min(1, maxDimension / Math.max(image.width, image.height))
  const canvas = document.createElement('canvas')

  try {
    for (let attempt = 0; attempt < 8; attempt += 1) {
      canvas.width = Math.max(1, Math.round(image.width * scale))
      canvas.height = Math.max(1, Math.round(image.height * scale))
      const context = canvas.getContext('2d')
      if (!context) throw new Error('Could not prepare the image for upload.')
      context.drawImage(image, 0, 0, canvas.width, canvas.height)

      const quality = Math.max(0.35, 0.82 - attempt * 0.07)
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality))
      if (!blob) throw new Error('Could not encode the selected image.')
      if (blob.size <= 600 * 1024) {
        return await new Promise((resolve, reject) => {
          const reader = new FileReader()
          reader.onload = () => resolve(reader.result)
          reader.onerror = () => reject(new Error('Could not read the selected image.'))
          reader.readAsDataURL(blob)
        })
      }
      scale *= 0.75
    }
  } finally {
    image.close()
  }

  throw new Error('Image could not be compressed to the upload limit. Try a smaller image.')
}

function readWebsiteConfig(value) {
  try {
    const parsed = typeof value === 'string' ? JSON.parse(value) : value
    const savedSections = Array.isArray(parsed) ? parsed : parsed?.sections
    const sections = defaultSections.map((section) => ({
      ...section,
      enabled: savedSections?.find((item) => item.id === section.id)?.enabled !== false,
    }))
    const orderedSections = Array.isArray(savedSections)
      ? [...savedSections, ...sections.filter((section) => !savedSections.some((item) => item.id === section.id))]
        .map((item) => sections.find((section) => section.id === item.id))
        .filter(Boolean)
      : sections
    return {
      sections: orderedSections,
      customCss: !Array.isArray(parsed) && typeof parsed?.customCss === 'string' ? parsed.customCss : '',
    }
  } catch (error) {
    console.error('Unable to parse venue website settings.', error)
    return { sections: defaultSections, customCss: '' }
  }
}

function buildFormState(venue) {
  return {
    headline: venue.headline || 'Tervetuloa viihtymään.',
    subheadline: venue.subheadline || 'Laadukkaita juomia, hyvää ruokaa ja rentoa tunnelmaa — varaa pöytä helposti verkossa.',
    address: venue.address || '',
    openingHours: venue.openingHours || '',
    externalWebsiteUrl: venue.externalWebsiteUrl || '',
    accentColor: venue.accentColor || '#B91C1C',
    bgColor: venue.bgColor || '#111111',
    heroImageUrl: venue.heroImageUrl || '',
  }
}

export default function WebsiteStudio({ venue, onVenueChange, menu, events, navigate }) {
  const { language, t } = useLanguage()
  const isFi = language === 'fi'

  const [form, setForm] = useState(() => buildFormState(venue))
  const [websiteConfig, setWebsiteConfig] = useState(() => readWebsiteConfig(venue.sectionsConfig))
  const [savedSnapshot, setSavedSnapshot] = useState(() => JSON.stringify({
    form: buildFormState(venue),
    config: readWebsiteConfig(venue.sectionsConfig),
  }))
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')
  const [imageMessage, setImageMessage] = useState('')
  const [saved, setSaved] = useState(false)
  const [linkCopied, setLinkCopied] = useState(false)
  const [bookingLinkCopied, setBookingLinkCopied] = useState(false)
  const [embedCopied, setEmbedCopied] = useState(false)
  const [guideOpen, setGuideOpen] = useState(false)
  const fileInput = useRef(null)

  const currentSnapshot = useMemo(
    () => JSON.stringify({ form, config: websiteConfig }),
    [form, websiteConfig],
  )
  const hasUnsavedChanges = currentSnapshot !== savedSnapshot

  useEffect(() => {
    if (!guideOpen) return undefined
    function onKeyDown(event) {
      if (event.key === 'Escape') setGuideOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [guideOpen])

  function changeField(field, value) {
    setForm((current) => ({ ...current, [field]: value }))
  }

  function toggleSection(id) {
    setWebsiteConfig((current) => ({
      ...current,
      sections: current.sections.map((section) => (
        section.id === id ? { ...section, enabled: !section.enabled } : section
      )),
    }))
  }

  function moveSection(index, direction) {
    setWebsiteConfig((current) => {
      const target = index + direction
      if (target < 0 || target >= current.sections.length) return current
      const sections = [...current.sections]
      const currentSection = sections[index]
      sections[index] = sections[target]
      sections[target] = currentSection
      return { ...current, sections }
    })
  }

  async function handleImageUpload(event) {
    const input = event.currentTarget
    const file = input.files?.[0]
    if (!file) return
    setUploading(true)
    setError('')
    setImageMessage('')
    try {
      const dataUrl = await imageFileToDataUrl(file)
      changeField('heroImageUrl', dataUrl)
      setImageMessage(t('website.imageUploaded'))
    } catch (uploadError) {
      setError(uploadError.message)
    } finally {
      setUploading(false)
      input.value = ''
    }
  }

  async function saveWebsite(event) {
    if (event?.preventDefault) event.preventDefault()
    setSaving(true)
    setError('')
    setSaved(false)
    try {
      const config = JSON.stringify({
        sections: websiteConfig.sections,
        customCss: websiteConfig.customCss,
      })
      if (config.length > 10000) throw new Error(t('website.cssTooLong'))
      const payload = {
        ...form,
        headline: form.headline.trim(),
        subheadline: form.subheadline.trim(),
        address: form.address.trim(),
        openingHours: form.openingHours.trim(),
        externalWebsiteUrl: form.externalWebsiteUrl.trim() || null,
        heroImageUrl: form.heroImageUrl.trim() || null,
        sectionsConfig: config,
      }
      const { venue: updated } = await updateVenue(payload)
      const nextForm = buildFormState(updated)
      const nextConfig = readWebsiteConfig(updated.sectionsConfig)
      setForm(nextForm)
      setWebsiteConfig(nextConfig)
      setSavedSnapshot(JSON.stringify({ form: nextForm, config: nextConfig }))
      onVenueChange(updated)
      setSaved(true)
      window.setTimeout(() => setSaved(false), 3000)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSaving(false)
    }
  }

  const publicUrl = `/v/${venue.slug}`
  const shareUrl = `${window.location.origin}${publicUrl}`
  const bookingAppUrl = `${window.location.origin}${publicUrl}?book=1&embed=1`
  const iframeSnippet = `<iframe src="${bookingAppUrl}" title="${venue.name} — ${isFi ? 'Pöytävaraus' : 'Table booking'}" width="100%" height="680" style="border:0;border-radius:12px;" loading="lazy"></iframe>`

  async function copyText(text, setCopiedState) {
    setError('')
    try {
      if (!navigator.clipboard?.writeText) throw new Error(t('website.copyLinkFailed'))
      await navigator.clipboard.writeText(text)
      setCopiedState(true)
      window.setTimeout(() => setCopiedState(false), 2500)
    } catch (copyError) {
      setError(copyError.message || t('website.copyLinkFailed'))
    }
  }

  const previewStyle = {
    '--venue-bg': form.bgColor,
    '--venue-accent': form.accentColor,
    '--venue-text': getContrastTextColor(form.bgColor),
    '--venue-muted': getContrastTextColor(form.bgColor),
    '--venue-button-text': getContrastTextColor(form.accentColor),
    '--preview-accent': form.accentColor,
    '--preview-bg': form.bgColor,
    backgroundColor: form.bgColor,
  }
  const trimmedHeroImage = form.heroImageUrl.trim()
  const isSafePreviewImage = trimmedHeroImage
    && !/["'\\\r\n]/.test(trimmedHeroImage)
    && (
      /^https?:\/\//i.test(trimmedHeroImage)
      || /^\/(?!\/)/.test(trimmedHeroImage)
      || /^data:image\/(?:png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmedHeroImage)
    )
  const previewHeroStyle = isSafePreviewImage
    ? {
      '--preview-hero-text': '#FFFFFF',
      backgroundImage: `linear-gradient(#0008,#0008),url("${trimmedHeroImage}")`,
      backgroundSize: 'cover',
      backgroundPosition: 'center',
    }
    : undefined
  const publishedEvents = events.filter((event) => event.published)
  const previewSectionLabels = {
    hero: t('website.preview.welcome'),
    menu: t('website.preview.menu'),
    events: t('website.preview.events'),
    hours: t('website.preview.location'),
  }

  return (
    <>
      {hasUnsavedChanges && (
        <div
          className="studio-unsaved-banner"
          role="status"
          aria-live="polite"
          style={{
            position: 'fixed',
            top: '1rem',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 60,
            display: 'flex',
            alignItems: 'center',
            gap: '0.75rem',
            padding: '0.6rem 0.9rem',
            borderRadius: '999px',
            background: 'rgba(20, 20, 22, 0.96)',
            border: '1px solid rgba(255, 255, 255, 0.16)',
            boxShadow: '0 10px 30px rgba(0, 0, 0, 0.45)',
            color: '#fff',
            fontSize: '0.85rem',
          }}
        >
          <AlertTriangle size={15} />
          <span>
            {isFi
              ? 'Sinulla on tallentamattomia muutoksia — tallenna ennen poistumista.'
              : 'You have unsaved changes — save before leaving this page.'}
          </span>
          <button
            className="button button-primary"
            type="button"
            disabled={saving || uploading}
            onClick={() => saveWebsite()}
            style={{ padding: '0.3rem 0.75rem', fontSize: '0.8rem' }}
          >
            {saving ? t('common.saving') : (isFi ? 'Tallenna' : 'Save')}
          </button>
        </div>
      )}

      <SectionTitle
        eyebrow={t('website.eyebrow')}
        title={t('nav.website')}
        description={t('website.description')}
        action={(
          <button className="button button-secondary" type="button" onClick={() => navigate(publicUrl)}>
            <Eye size={16} /> {t('website.openPreview')}
          </button>
        )}
      />

      <form onSubmit={saveWebsite}>
        <div className="studio-grid">
          <Panel title={t('website.appearance')} label={t('website.themeConfiguration')}>
            <div className="studio-controls website-studio-fields">
              <label className="field">
                <span>{t('website.headline')}</span>
                <input required maxLength="200" value={form.headline} onChange={(event) => changeField('headline', event.target.value)} />
              </label>
              <label className="field">
                <span>{t('website.subheadline')}</span>
                <textarea rows="3" maxLength="500" value={form.subheadline} onChange={(event) => changeField('subheadline', event.target.value)} />
              </label>
              <label className="field">
                <span>{t('settings.address')}</span>
                <input required maxLength="300" value={form.address} onChange={(event) => changeField('address', event.target.value)} />
              </label>
              <label className="field">
                <span>{t('settings.openingHours')}</span>
                <input required maxLength="300" value={form.openingHours} onChange={(event) => changeField('openingHours', event.target.value)} />
              </label>
              <label className="field">
                <span>{t('website.externalWebsiteUrl')}</span>
                <input
                  type="url"
                  maxLength="2048"
                  value={form.externalWebsiteUrl}
                  onChange={(event) => changeField('externalWebsiteUrl', event.target.value)}
                  placeholder="https://ravintolasi.fi"
                />
                <small>{t('website.externalWebsiteHelp')}</small>
              </label>
              <div className="field website-image-field">
                <span>{t('website.heroImageUrl')}</span>
                <input type="text" maxLength="800000" value={form.heroImageUrl} onChange={(event) => { changeField('heroImageUrl', event.target.value); setImageMessage('') }} placeholder="https://" />
                <label className="button button-secondary website-image-upload">
                  <ImagePlus size={16} />
                  {uploading ? t('common.saving') : t('website.uploadImage')}
                  <input ref={fileInput} type="file" accept="image/*" disabled={uploading} onChange={handleImageUpload} />
                </label>
                {imageMessage && <small className="website-image-message">{imageMessage}</small>}
              </div>
              <label className="color-control">
                <span><strong>{t('website.accentColor')}</strong><small>{t('website.accentHelp')}</small></span>
                <input type="color" value={form.accentColor} onChange={(event) => changeField('accentColor', event.target.value)} />
              </label>
              <label className="color-control">
                <span><strong>{t('website.backgroundColor')}</strong><small>{t('website.backgroundHelp')}</small></span>
                <input type="color" value={form.bgColor} onChange={(event) => changeField('bgColor', event.target.value)} />
              </label>

              <div className="studio-note">
                <ExternalLink size={17} />
                <div className="studio-share-link">
                  <p>{shareUrl}</p>
                  <button className="button button-secondary" type="button" onClick={() => copyText(shareUrl, setLinkCopied)}>
                    {linkCopied ? <Check size={15} /> : <Copy size={15} />}
                    {linkCopied ? t('website.linkCopied') : t('website.copyLink')}
                  </button>
                </div>
              </div>

              <div className="studio-note">
                <BookOpen size={17} />
                <div className="studio-share-link">
                  <strong>{isFi ? 'Varaussovelluksen linkki' : 'Booking application link'}</strong>
                  <p>{bookingAppUrl}</p>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                    <button className="button button-secondary" type="button" onClick={() => copyText(bookingAppUrl, setBookingLinkCopied)}>
                      {bookingLinkCopied ? <Check size={15} /> : <Copy size={15} />}
                      {bookingLinkCopied
                        ? (isFi ? 'Linkki kopioitu' : 'Link copied')
                        : (isFi ? 'Kopioi varauslinkki' : 'Copy booking link')}
                    </button>
                    <button className="button button-secondary" type="button" onClick={() => setGuideOpen(true)}>
                      <BookOpen size={15} />
                      {isFi ? 'Käyttöohje' : 'Guide'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </Panel>

          <Panel title={t('website.livePreview')} label={t('website.publicPage')}>
            <div className="website-preview live-website-preview" style={previewStyle}>
              <div className="preview-nav">
                <strong>{venue.name}</strong>
                {websiteConfig.sections.filter((section) => section.enabled).map((section) => (
                  <span key={section.id}>{previewSectionLabels[section.id] || t(`website.section.${section.id}`)}</span>
                ))}
              </div>
              <div className="preview-hero" style={previewHeroStyle}>
                <div className="eyebrow">{form.address} / {form.openingHours}</div>
                <h2>{form.headline}</h2>
                <p>{form.subheadline}</p>
                <span className="preview-cta">{t('website.preview.reserve')} ↗</span>
              </div>
              <div className="preview-live-content">
                {menu.slice(0, 3).map((item) => (
                  <div key={item.id}><span>{item.name}</span><strong>{formatPrice(item.price ?? item.priceCents / 100)}</strong></div>
                ))}
                {publishedEvents.slice(0, 2).map((event) => (
                  <div key={event.id}><span>{event.title}</span><strong>{event.date}</strong></div>
                ))}
              </div>
              <div className="preview-bottom">
                <span>{menu.length} {t('website.preview.menu')}</span>
                <span>{publishedEvents.length} {t('website.preview.events')}</span>
                <span>{t('website.preview.location')}</span>
              </div>
            </div>
          </Panel>
        </div>

        <Panel title={t('website.sections')} label={t('website.pageConfiguration')}>
          <div className="section-config-list website-sections-list">
            {websiteConfig.sections.map((section, index) => (
              <div className="website-section-toggle" key={section.id}>
                <span className="section-config-number">0{index + 1}</span>
                <strong>{t(`website.section.${section.id}`)}</strong>
                <div className="website-section-reorder">
                  <button type="button" className="small-action" disabled={index === 0} onClick={() => moveSection(index, -1)} aria-label={`${t('website.moveUp')} ${t(`website.section.${section.id}`)}`}><ArrowUp size={14} /></button>
                  <button type="button" className="small-action" disabled={index === websiteConfig.sections.length - 1} onClick={() => moveSection(index, 1)} aria-label={`${t('website.moveDown')} ${t(`website.section.${section.id}`)}`}><ArrowDown size={14} /></button>
                </div>
                <span className={`section-config-status ${section.enabled ? '' : 'is-disabled'}`}>
                  {section.enabled ? t('website.enabled') : t('website.disabled')}
                </span>
                <label className="website-section-switch">
                  <input type="checkbox" checked={section.enabled} onChange={() => toggleSection(section.id)} aria-label={`${t(`website.section.${section.id}`)} ${t('website.enabled')}`} />
                  <i aria-hidden="true" />
                </label>
              </div>
            ))}
          </div>
        </Panel>

        <details className="advanced-css-panel">
          <summary>{t('website.advancedCss')}</summary>
          <p>{t('website.advancedCssHelp')}</p>
          <label className="field">
            <span>{t('website.customCss')}</span>
            <textarea rows="9" maxLength="8500" spellCheck="false" value={websiteConfig.customCss} onChange={(event) => setWebsiteConfig((current) => ({ ...current, customCss: event.target.value }))} placeholder=".public-hero { letter-spacing: 0.02em; }" />
          </label>
        </details>

        {error && <div className="inline-error" role="alert">{error}</div>}
        {saved && <div className="settings-toast" role="status"><Check size={16} />{t('website.saved')}</div>}
        <div className="settings-save-row">
          <button className="button button-primary" type="submit" disabled={saving || uploading}>
            {saved ? <Check size={16} /> : <Save size={16} />}
            {saving ? t('common.saving') : saved ? t('website.saved') : t('common.save')}
          </button>
        </div>
      </form>

      {guideOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={isFi ? 'Varaussovelluksen linkin käyttöohje' : 'Booking link guide'}
          onClick={() => setGuideOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 80,
            background: 'rgba(0, 0, 0, 0.72)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
          }}
        >
          <div
            onClick={(event) => event.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '540px',
              background: '#17171a',
              border: '1px solid rgba(255, 255, 255, 0.14)',
              borderRadius: '14px',
              padding: '1.25rem 1.4rem',
              color: '#fff',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.9rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1rem' }}>
              <h3 style={{ margin: 0, fontSize: '1.05rem' }}>
                {isFi ? 'Varaussovelluksen linkin käyttö' : 'How to use the booking link'}
              </h3>
              <button
                type="button"
                className="small-action"
                onClick={() => setGuideOpen(false)}
                aria-label={isFi ? 'Sulje ohje' : 'Close guide'}
              >
                <X size={16} />
              </button>
            </div>

            <p style={{ margin: 0, fontSize: '0.9rem', opacity: 0.88 }}>
              {isFi
                ? 'Tämä linkki avaa pelkän varauslomakkeen ilman muuta sivuston sisältöä — sopii suoraan oman kotisivusi "Varaa pöytä" -painikkeeseen.'
                : 'This link opens only the booking form without extra page sections — ideal for a "Reserve a Table" button on your existing website.'}
            </p>

            <ol style={{ margin: 0, paddingLeft: '1.2rem', display: 'flex', flexDirection: 'column', gap: '0.45rem', fontSize: '0.88rem' }}>
              <li>
                {isFi
                  ? 'Kopioi varaussovelluksen linkki yllä olevalla painikkeella.'
                  : 'Copy the booking application link using the copy button.'}
              </li>
              <li>
                {isFi
                  ? 'Liitä se oman kotisivusi varauspainikkeen tai -linkin osoitteeksi (esim. Squarespace, Wix, WordPress tai oma koodi).'
                  : 'Paste it as the destination URL on your existing website’s booking button or link (e.g. Squarespace, Wix, WordPress, or custom HTML).'}
              </li>
              <li>
                {isFi
                  ? 'Jos haluat upottaa varauslomakkeen suoraan sivulle, voit liittää alle valmiin upotuskoodin HTML-lohkoon.'
                  : 'If you prefer embedding the form inside a page, paste the snippet below into an HTML/embed block.'}
              </li>
            </ol>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
              <span style={{ fontSize: '0.8rem', opacity: 0.78 }}>
                {isFi ? 'Valinnainen upotuskoodi (HTML)' : 'Optional embed snippet (HTML)'}
              </span>
              <textarea
                readOnly
                rows="3"
                value={iframeSnippet}
                style={{
                  width: '100%',
                  fontSize: '0.78rem',
                  fontFamily: 'monospace',
                  background: '#0f0f12',
                  color: '#e5e7eb',
                  border: '1px solid rgba(255, 255, 255, 0.14)',
                  borderRadius: '8px',
                  padding: '0.6rem',
                }}
              />
              <div>
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={() => copyText(iframeSnippet, setEmbedCopied)}
                >
                  {embedCopied ? <Check size={15} /> : <Copy size={15} />}
                  {embedCopied
                    ? (isFi ? 'Upotuskoodi kopioitu' : 'Embed copied')
                    : (isFi ? 'Kopioi upotuskoodi' : 'Copy embed snippet')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  )
}