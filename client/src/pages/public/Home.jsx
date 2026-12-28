import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, ArrowUpRight, Check, X } from 'lucide-react'
import { createPublicReservation, getPublicAvailability, getPublicVenue } from '../../api'
import { useLanguage } from '../../context/useLanguage'
import { formatPrice } from '../../utils/formatPrice'
import { getContrastTextColor } from '../../utils/getContrastTextColor'

function localDateOffset(days) {
  const date = new Date()
  date.setDate(date.getDate() + days)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

const defaultSections = [
  { id: 'hero', enabled: true },
  { id: 'menu', enabled: true },
  { id: 'events', enabled: true },
  { id: 'hours', enabled: true },
]

const demoMenuTranslations = {
  'Old Fashioned': {
    name: 'Vanhanaikainen',
    category: 'Cocktailit',
    description: 'Bourbonia, aromaattisia katkeroita ja appelsiinia.',
  },
  'Espresso Martini': {
    name: 'Espresso Martini',
    category: 'Cocktailit',
    description: 'Vodkaa, tuoretta espressoa ja kahvilikööriä.',
  },
  'Nordic Gin & Tonic': {
    name: 'Pohjoinen Gin & Tonic',
    category: 'Cocktailit',
    description: 'Suomalaista giniä, tonicia ja sesongin yrttejä.',
  },
  'Salmon Toast': {
    name: 'Lohileipä',
    category: 'Ruoka',
    description: 'Savulohta, tilliä ja saaristolaisleipää.',
  },
  'House Lemonade': {
    name: 'Talon limonadi',
    category: 'Alkoholiton',
    description: 'Tuoretta sitruunaa, yrttejä ja kivennäisvettä.',
  },
}

const demoEventTranslations = {
  'Friday Jazz Sessions': {
    title: 'Perjantain jazzillat',
    description: 'Elävää jazzia ja cocktaileja pitkälle iltaan.',
  },
  'Nordic Cocktail Night': {
    title: 'Pohjoinen cocktail-ilta',
    description: 'Maistelulajitelma suomalaisista raaka-aineista.',
  },
}

function sanitizeCustomCss(value) {
  return value
    .replace(/[<>]/g, '')
    .replace(/javascript\s*:/gi, '')
    .replace(/@import\b/gi, '')
}

function readPublicConfig(config) {
  try {
    const parsed = typeof config === 'string' ? JSON.parse(config) : config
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
      customCss: !Array.isArray(parsed) && typeof parsed?.customCss === 'string'
        ? sanitizeCustomCss(parsed.customCss)
        : '',
    }
  } catch (error) {
    console.error('Unable to parse public venue configuration.', error)
    return { sections: defaultSections, customCss: '' }
  }
}

export default function PublicPreview({ slug }) {
  const { language, t } = useLanguage()
  const searchParams = useMemo(() => new URLSearchParams(window.location.search), [])
  const autoBookParam = searchParams.get('book') === '1'
  const isEmbed = searchParams.get('embed') === '1'

  const [loadResult, setLoadResult] = useState({ slug: null, data: null, error: '' })
  const [bookingOpen, setBookingOpen] = useState(() => autoBookParam || isEmbed)
  const [autoScrolled, setAutoScrolled] = useState(false)
  const [date, setDate] = useState(() => localDateOffset(1))
  const [partySize, setPartySize] = useState(2)
  const [slots, setSlots] = useState([])
  const [time, setTime] = useState('')
  const [guestName, setGuestName] = useState('')
  const [guestEmail, setGuestEmail] = useState('')
  const [guestPhone, setGuestPhone] = useState('')
  const [notes, setNotes] = useState('')
  const [bookingError, setBookingError] = useState('')
  const [bookingSuccess, setBookingSuccess] = useState('')
  const [bookingLoading, setBookingLoading] = useState(false)

  const requestSlug = slug || 'default'
  const loading = loadResult.slug !== requestSlug
  const publicData = loading ? null : loadResult.data
  const loadError = loading ? '' : loadResult.error
  const venue = publicData?.venue
  const isBarmanDemo = venue?.slug === 'barman-ravintola'
  const venueHeadline = isBarmanDemo && language === 'en'
    ? 'The best flavours and atmosphere of the night.'
    : venue?.headline
  const venueSubheadline = isBarmanDemo && language === 'en'
    ? 'Handcrafted cocktails, seasonal dishes and relaxed company in the heart of Helsinki.'
    : venue?.subheadline
  const menuItems = publicData?.menuItems || []
  const events = publicData?.events || []
  const venueConfig = useMemo(() => readPublicConfig(venue?.sectionsConfig), [venue?.sectionsConfig])
  const enabledSections = new Set(venueConfig.sections.filter((section) => section.enabled).map((section) => section.id))
  const sectionOrder = (id) => {
    const index = venueConfig.sections.findIndex((section) => section.id === id)
    return index === -1 ? venueConfig.sections.length : index
  }
  const cssVars = useMemo(() => {
    const accentColor = venue?.accentColor || '#B91C1C'
    const bgColor = venue?.bgColor || '#111111'
    const textColor = getContrastTextColor(bgColor)
    return {
      '--venue-bg': bgColor,
      '--venue-accent': accentColor,
      '--venue-text': textColor,
      '--venue-muted': textColor,
      '--venue-button-text': getContrastTextColor(accentColor),
      '--preview-accent': accentColor,
      '--preview-bg': bgColor,
    }
  }, [venue?.accentColor, venue?.bgColor])

  useEffect(() => {
    let active = true
    getPublicVenue(requestSlug)
      .then((data) => {
        if (active) setLoadResult({ slug: requestSlug, data, error: '' })
      })
      .catch((error) => {
        if (active) {
          setLoadResult({
            slug: requestSlug,
            data: null,
            error: error.status === 402 && error.message === 'VENUE_OFFLINE'
              ? 'VENUE_OFFLINE'
              : error.message,
          })
        }
      })
    return () => {
      active = false
    }
  }, [requestSlug])

  useEffect(() => {
    if (!venue || autoScrolled) return
    if (autoBookParam || isEmbed) {
      setBookingOpen(true)
      setAutoScrolled(true)
      if (!isEmbed) {
        requestAnimationFrame(() => {
          document.getElementById('public-contact')?.scrollIntoView({ behavior: 'smooth' })
        })
      }
    }
  }, [venue, autoBookParam, isEmbed, autoScrolled])

  useEffect(() => {
    if (!bookingOpen || !publicData?.venue?.slug) return undefined
    let active = true
    getPublicAvailability(publicData.venue.slug, date, partySize)
      .then((data) => {
        if (!active) return
        setSlots(data.slots)
        setTime((current) => data.slots.some((slot) => slot.time === current && slot.available)
          ? current
          : data.slots.find((slot) => slot.available)?.time || '')
      })
      .catch((error) => {
        if (!active) return
        if (error.status === 402 && error.message === 'VENUE_OFFLINE') {
          setLoadResult({ slug: requestSlug, data: null, error: 'VENUE_OFFLINE' })
        } else {
          setBookingError(error.message)
        }
      })
    return () => {
      active = false
    }
  }, [bookingOpen, date, partySize, publicData?.venue?.slug, requestSlug])

  function openBooking() {
    setBookingOpen(true)
    setBookingError('')
    setBookingSuccess('')
    if (!isEmbed) {
      document.getElementById('public-contact')?.scrollIntoView({ behavior: 'smooth' })
    }
  }

  async function submitBooking(event) {
    event.preventDefault()
    setBookingLoading(true)
    setBookingError('')
    setBookingSuccess('')
    try {
      const result = await createPublicReservation(venue.slug, {
        guestName: guestName.trim(),
        guestEmail: guestEmail.trim() || undefined,
        guestPhone: guestPhone.trim() || undefined,
        partySize: Number(partySize),
        date,
        time,
        notes: notes.trim() || undefined,
      })
      setBookingSuccess(`${result.venueName}: reservation received for ${date} at ${time}.`)
      setGuestName('')
      setGuestEmail('')
      setGuestPhone('')
      setNotes('')
    } catch (error) {
      if (error.status === 402 && error.message === 'VENUE_OFFLINE') {
        setLoadResult({ slug: requestSlug, data: null, error: 'VENUE_OFFLINE' })
      } else {
        setBookingError(error.message)
      }
    } finally {
      setBookingLoading(false)
    }
  }

  if (loading) return <main className="public-loading" role="status">Loading venue…</main>
  if (loadError === 'VENUE_OFFLINE') {
    return (
      <main className="public-offline-screen" role="status">
        <div className="eyebrow">BARMAN</div>
        <h1>{language === 'fi'
          ? 'Tämä varaus- ja verkkosivu on tilapäisesti pois käytöstä'
          : 'This venue page is currently offline'}</h1>
      </main>
    )
  }
  if (loadError || !venue) {
    return <main className="public-loading" role="alert">{loadError || 'Venue could not be loaded.'}</main>
  }

  const rawHeroImage = typeof venue.heroImageUrl === 'string' ? venue.heroImageUrl.trim() : ''
  const isSafeHeroImage = rawHeroImage
    && !/["'\\\r\n]/.test(rawHeroImage)
    && (
      /^https?:\/\//i.test(rawHeroImage)
      || /^\/(?!\/)/.test(rawHeroImage)
      || /^data:image\/(?:png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(rawHeroImage)
    )
  const heroImageSrc = isSafeHeroImage ? rawHeroImage : '/demo-hero.jpg'
  const rawExternalUrl = typeof venue.externalWebsiteUrl === 'string' ? venue.externalWebsiteUrl.trim() : ''
  const safeExternalUrl = /^https?:\/\//i.test(rawExternalUrl) ? rawExternalUrl : ''
  const showBookingForm = bookingOpen || isEmbed

  return (
    <div className={`public-site live-public-site${isEmbed ? ' public-site--embed' : ''}`} style={cssVars}>
      {venueConfig.customCss && <style data-venue-custom-css>{venueConfig.customCss}</style>}
      {!isEmbed && (
        <header className="public-header">
          <a className="public-logo" href="#public-home">{venue.name}</a>
          <nav>
            {safeExternalUrl && (
              <a href={safeExternalUrl} target="_blank" rel="noopener noreferrer">
                {language === 'fi' ? '← Kotisivuille' : '← Main Website'}
              </a>
            )}
            {enabledSections.has('menu') && <a href="#public-menu">{language === 'fi' ? 'LISTALLA' : 'MENU'}</a>}
            {enabledSections.has('events') && events.length > 0 && <a href="#public-events">{language === 'fi' ? 'TAPAHTUMAT' : 'EVENTS'}</a>}
            {enabledSections.has('hours') && <a href="#public-contact">{language === 'fi' ? 'SIJAINTI' : 'LOCATION'}</a>}
          </nav>
          <button className="button button-primary" type="button" onClick={openBooking}>
            {language === 'fi' ? 'Varaa pöytä' : 'Reserve a Table'}
          </button>
        </header>
      )}

      <main id="public-home" className="public-sections-layout">
        {!isEmbed && enabledSections.has('hero') && (
          <section
            className="public-hero public-hero--fullbleed"
            aria-label={language === 'fi' ? 'Ravintolan tunnelmallinen sisustus' : 'Atmospheric restaurant interior'}
            style={{
              order: sectionOrder('hero'),
              position: 'relative',
              display: 'block',
              width: '100%',
              minHeight: '72vh',
              overflow: 'hidden',
              backgroundColor: 'var(--venue-bg)',
            }}
          >
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                inset: 0,
                backgroundImage: `url("${heroImageSrc}")`,
                backgroundPosition: 'center',
                backgroundSize: 'cover',
                backgroundRepeat: 'no-repeat',
              }}
            />
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                inset: 0,
                background:
                  'linear-gradient(90deg, rgba(16, 17, 14, 0.88) 0%, rgba(16, 17, 14, 0.62) 55%, rgba(16, 17, 14, 0.42) 100%)',
              }}
            />
            <div
              className="public-hero-copy"
              style={{
                position: 'relative',
                zIndex: 1,
                maxWidth: '1200px',
                margin: '0 auto',
                padding: '5rem 2rem',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                minHeight: '72vh',
              }}
            >
              <div>
                <div className="eyebrow">
                  {venue.address}
                  {venue.openingHours ? ` · ${venue.openingHours}` : ''}
                </div>
                <h1>{venueHeadline}</h1>
                <p>{venueSubheadline}</p>
                <button className="button button-primary" type="button" onClick={openBooking}>
                  {language === 'fi' ? 'Varaa pöytä' : 'Reserve a Table'} <ArrowRight size={16} />
                </button>
              </div>
            </div>
          </section>
        )}

        {!isEmbed && enabledSections.has('menu') && <section id="public-menu" className="public-section" style={{ order: sectionOrder('menu') }}>
          <div className="public-section-heading">
            <div><div className="eyebrow">01 / {language === 'fi' ? 'RUOKA JA JUOMA' : 'FOOD & DRINK'}</div><h2>{language === 'fi' ? 'Listalla.' : 'On the menu.'}</h2></div>
            <span>{language === 'fi' ? 'JUOMAT' : 'SELECTED DRINKS'}</span>
          </div>
          <div className="public-menu-grid">
            {menuItems.map((item) => {
              const englishName = item.name.split(' / ')[0]
              const translation = isBarmanDemo ? demoMenuTranslations[englishName] : null
              const displayItem = isBarmanDemo
                ? {
                  ...item,
                  name: language === 'fi' ? translation?.name || englishName : englishName,
                  category: language === 'fi'
                    ? translation?.category || item.category
                    : item.category,
                  description: language === 'fi'
                    ? translation?.description || item.description
                    : item.description,
                }
                : item
              return (
                <article className="public-menu-item" key={item.id}>
                  <div><span>{displayItem.category}</span><h3>{displayItem.name}</h3><p>{displayItem.description}</p></div>
                  <strong>{formatPrice(item.price ?? item.priceCents / 100)}</strong>
                </article>
              )
            })}
            {menuItems.length === 0 && <p>{language === 'fi' ? 'Ruokalista päivittyy pian.' : 'Our menu is being updated.'}</p>}
          </div>
        </section>}

        {!isEmbed && enabledSections.has('events') && events.length > 0 && <section id="public-events" className="public-section public-events" style={{ order: sectionOrder('events') }}>
          <div className="public-section-heading">
            <div><div className="eyebrow">02 / {language === 'fi' ? 'TULOSSA' : "WHAT'S ON"}</div><h2>{language === 'fi' ? 'Tulevat tapahtumat.' : 'Coming up.'}</h2></div>
            <span>{language === 'fi' ? 'TAPAHTUMAT' : 'UPCOMING EVENTS'}</span>
          </div>
          {events.map((item) => {
            const englishTitle = item.title.split(' / ')[0]
            const translation = isBarmanDemo ? demoEventTranslations[englishTitle] : null
            return (
              <article className="public-event" key={item.id}>
                <div className="public-event-date">{item.date} / {item.time}</div>
                <div>
                  <h3>{language === 'fi' ? translation?.title || englishTitle : englishTitle}</h3>
                  <p>{language === 'fi' ? translation?.description || item.description : item.description}</p>
                </div>
                <ArrowUpRight size={20} />
              </article>
            )
          })}
        </section>}

        <section id="public-contact" className="public-contact" style={{ order: sectionOrder('hours') }}>
          {!isEmbed && enabledSections.has('hours') && (
            <div className="public-contact-details">
              <div className="eyebrow">04 / {language === 'fi' ? 'AUKIOLOAJAT JA SIJAINTI' : 'HOURS & LOCATION'}</div>
              <h2>{language === 'fi' ? 'Nähdään pian.' : 'See you soon.'}</h2>
              <p>{venue.address}</p>
              <p>{venue.openingHours}</p>
            </div>
          )}
          {!isEmbed && (
            <button className="button button-secondary" type="button" onClick={() => setBookingOpen((open) => !open)}>
              {language === 'fi' ? 'Varaa pöytä' : 'Reserve a Table'}
            </button>
          )}

          {showBookingForm && (
            <form className="public-booking-form" onSubmit={submitBooking}>
              <h3>{language === 'fi' ? 'Varaa pöytä' : 'Make a reservation'}</h3>
              <div className="public-booking-grid">
                <label className="field"><span>{language === 'fi' ? 'Nimi' : 'Name'}</span><input required value={guestName} onChange={(event) => setGuestName(event.target.value)} /></label>
                <label className="field"><span>{language === 'fi' ? 'Seurue' : 'Party size'}</span><input required type="number" min="1" max="20" value={partySize} onChange={(event) => setPartySize(Number(event.target.value))} /></label>
                <label className="field"><span>{language === 'fi' ? 'Sähköposti (valinnainen)' : 'Email (optional)'}</span><input type="email" value={guestEmail} onChange={(event) => setGuestEmail(event.target.value)} /></label>
                <label className="field"><span>{t('form.phoneRequired')}</span><input required type="tel" value={guestPhone} onChange={(event) => setGuestPhone(event.target.value)} /></label>
                <p className="public-contact-help">{t('form.contactHelp')}</p>
                <label className="field"><span>{language === 'fi' ? 'Päivä' : 'Date'}</span><input required type="date" min={localDateOffset(0)} value={date} onChange={(event) => setDate(event.target.value)} /></label>
                <label className="field"><span>{language === 'fi' ? 'Aika' : 'Time'}</span>
                  <select required value={time} onChange={(event) => setTime(event.target.value)}>
                    <option value="">{language === 'fi' ? 'Valitse aika' : 'Choose a time'}</option>
                    {slots.map((slot) => <option key={slot.time} value={slot.time} disabled={!slot.available}>{slot.time}{slot.available ? '' : ` · ${language === 'fi' ? 'Täynnä' : 'Unavailable'}`}</option>)}
                  </select>
                </label>
                <label className="field public-booking-notes"><span>{language === 'fi' ? 'Lisätiedot' : 'Notes'}</span><textarea rows="2" value={notes} onChange={(event) => setNotes(event.target.value)} /></label>
              </div>
              {bookingError && <p className="form-error" role="alert">{bookingError}</p>}
              {bookingSuccess && <p className="booking-success" role="status"><Check size={16} />{bookingSuccess}</p>}
              <button className="button button-primary" type="submit" disabled={bookingLoading || !time}>
                {bookingLoading ? (language === 'fi' ? 'Lähetetään…' : 'Sending…') : (language === 'fi' ? 'Lähetä varaus' : 'Request booking')}
              </button>
              {!isEmbed && (
                <button className="public-booking-close" type="button" onClick={() => setBookingOpen(false)} aria-label={language === 'fi' ? 'Sulje varauslomake' : 'Close booking form'}><X size={15} /></button>
              )}
            </form>
          )}
        </section>
      </main>
      {!isEmbed && (
        <footer className="public-footer">{venue.name} <span>///</span> POWERED BY BARMAN</footer>
      )}
    </div>
  )
}