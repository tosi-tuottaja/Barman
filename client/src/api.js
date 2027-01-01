async function request(path, options = {}, isPublic = false) {
  const response = await fetch(`/api${path}`, {
    ...options,
    credentials: isPublic ? 'omit' : 'include',
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
  })

  const data = await response.json().catch(() => ({}))

  if (!response.ok) {
    const error = new Error(data.error || 'Something went wrong')
    error.status = response.status
    throw error
  }

  return data
}

function resourcePath(resource, id) {
  return id === undefined ? `/${resource}` : `/${resource}/${encodeURIComponent(id)}`
}

const DEMO_MODE_KEY = 'barman-demo-mode'
const DEMO_STATE_KEY = 'barman-demo-state'
const DEMO_SLUG = 'barman-ravintola'
const DEMO_SLOTS = [
  '17:00', '17:30', '18:00', '18:30', '19:00', '19:30',
  '20:00', '20:30', '21:00', '21:30', '22:00',
]

let demoModeFallback = false
let demoState

function localDateString(date = new Date()) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function dateAfterDays(days) {
  const date = new Date()
  date.setDate(date.getDate() + days)
  return localDateString(date)
}

function copy(value) {
  return JSON.parse(JSON.stringify(value))
}

function createDemoState() {
  const today = localDateString()
  const events = [
    { id: 1, title: 'Jazz-ilta / Jazz Night', date: dateAfterDays(3), time: '19:00', description: 'Elävää jazzia ja talon cocktaileja.', published: true },
    { id: 2, title: 'Kesän makuja / Taste of Summer', date: dateAfterDays(8), time: '18:00', description: 'Sesongin annoksia ja raikkaita juomia.', published: true },
  ]

  return {
    venue: {
      id: 1,
      slug: DEMO_SLUG,
      name: 'Barman Ravintola',
      headline: 'Illan parhaat maut ja tunnelma.',
      subheadline: 'Käsintehtyjä cocktaileja, sesongin annoksia ja rentoa yhdessäoloa Helsingin sydämessä.',
      address: 'Esimerkkikatu 12, 00100 Helsinki',
      openingHours: 'Ti–To 16–00, Pe–La 16–02',
      heroImageUrl: '/demo-hero.jpg',
      accentColor: '#D5A34B',
      bgColor: '#111315',
      sectionsConfig: '[{"id":"hero","label":"Hero","enabled":true},{"id":"menu","label":"Menu","enabled":true},{"id":"events","label":"Events","enabled":true}]',
      externalWebsiteUrl: null,
      plan: 'ACTIVE',
      trialEndsAt: null,
    },
    rooms: [
      { id: 1, venueId: 1, name: 'Pääsali / Main Hall', sortOrder: 0, isDefault: true, archivedAt: null },
      { id: 2, venueId: 1, name: 'Bar', sortOrder: 1, isDefault: false, archivedAt: null },
      { id: 3, venueId: 1, name: 'Terrace', sortOrder: 2, isDefault: false, archivedAt: null },
    ],
    tables: [
      { id: 1, name: 'T-01', capacity: 2, zone: 'Main Floor', status: 'RESERVED' },
      { id: 2, name: 'T-02', capacity: 4, zone: 'Main Floor', status: 'OCCUPIED' },
      { id: 3, name: 'T-03', capacity: 4, zone: 'Main Floor', status: 'RESERVED' },
      { id: 4, name: 'T-04', capacity: 6, zone: 'Terrace', status: 'RESERVED' },
      { id: 5, name: 'T-05', capacity: 2, zone: 'Bar', status: 'AVAILABLE' },
      { id: 6, name: 'T-06', capacity: 4, zone: 'Bar', status: 'AVAILABLE' },
      { id: 7, name: 'T-07', capacity: 6, zone: 'Terrace', status: 'AVAILABLE' },
      { id: 8, name: 'T-08', capacity: 4, zone: 'Main Floor', status: 'AVAILABLE' },
    ].map((table) => ({
      ...table,
      venueId: 1,
      roomId: table.zone === 'Main Floor' ? 1 : table.zone === 'Bar' ? 2 : 3,
    })),
    menuItems: [
      { id: 1, name: 'Pohjolan Old Fashioned', category: 'Cocktails', description: 'Ruisviskiä, vaahteraa ja aromaattisia bittereitä.', price: 14.5, available: true },
      { id: 2, name: 'Espresso Martini', category: 'Cocktails', description: 'Vodkaa, tuoretta espressoa ja kahvilikööriä.', price: 13, available: true },
      { id: 3, name: 'Metsä & tonic / Forest Gin & Tonic', category: 'Cocktails', description: 'Kotimaista giniä, kuusenkerkkää ja tonic-vettä.', price: 12.5, available: true },
      { id: 4, name: 'Paahdettu kukkakaali / Roasted Cauliflower', category: 'Food', description: 'Tahinikreemiä, yrttejä ja paahdettuja siemeniä.', price: 15, available: true },
      { id: 5, name: 'Talon sitruunapiirakka / Lemon Tart', category: 'Desserts', description: 'Sitruunaa, marenkia ja kauden marjoja.', price: 9.5, available: true },
    ].map((item) => ({ ...item, venueId: 1, priceCents: Math.round(item.price * 100) })),
    events: events.map((event) => ({
      ...event,
      venueId: 1,
      startsAt: new Date(`${event.date}T${event.time}:00`).toISOString(),
    })),
    reservations: [
      { id: 1, tableId: 1, guestName: 'Aino Korhonen', guestEmail: 'aino@example.fi', guestPhone: '+358 40 123 4567', partySize: 2, date: today, time: '18:00', status: 'CONFIRMED', notes: 'Ikkunapöytä, jos mahdollista.' },
      { id: 2, tableId: 2, guestName: 'Mikael Laine', guestEmail: 'mikael@example.fi', guestPhone: '+358 50 234 5678', partySize: 4, date: today, time: '18:30', status: 'SEATED', notes: '' },
      { id: 3, tableId: 3, guestName: 'Sofia Niemi', guestEmail: null, guestPhone: '+358 44 345 6789', partySize: 3, date: today, time: '19:30', status: 'CONFIRMED', notes: 'Syntymäpäivä.' },
      { id: 4, tableId: 4, guestName: 'Elias Virtanen', guestEmail: 'elias@example.fi', guestPhone: '+358 45 456 7890', partySize: 5, date: today, time: '20:00', status: 'PENDING', notes: 'Lastenrattaat mukana.' },
    ].map((reservation) => ({
      ...reservation,
      venueId: 1,
      createdAt: new Date().toISOString(),
    })),
  }
}

export function isDemoMode() {
  try {
    return typeof window !== 'undefined'
      ? window.sessionStorage.getItem(DEMO_MODE_KEY) === 'true'
      : demoModeFallback
  } catch (error) {
    console.error('Unable to read the browser demo session.', error)
    return demoModeFallback
  }
}

export function enterDemoMode() {
  demoModeFallback = true
  try {
    window.sessionStorage.setItem(DEMO_MODE_KEY, 'true')
  } catch (error) {
    console.error('Unable to save the browser demo session.', error)
  }
  getDemoState()
  saveDemoState()
}

export function exitDemoMode() {
  demoModeFallback = false
  demoState = undefined
  try {
    if (typeof window !== 'undefined') {
      window.sessionStorage.removeItem(DEMO_MODE_KEY)
      window.sessionStorage.removeItem(DEMO_STATE_KEY)
    }
  } catch (error) {
    console.error('Unable to clear the browser demo session.', error)
  }
}

function getDemoState() {
  if (demoState) return demoState

  try {
    const savedState = window.sessionStorage.getItem(DEMO_STATE_KEY)
    if (savedState) demoState = JSON.parse(savedState)
  } catch (error) {
    console.error('Unable to restore the browser demo data.', error)
  }

  if (!demoState) demoState = createDemoState()
  return demoState
}

function saveDemoState() {
  try {
    window.sessionStorage.setItem(DEMO_STATE_KEY, JSON.stringify(getDemoState()))
  } catch (error) {
    console.error('Unable to save the browser demo data.', error)
  }
}

function notFoundError(resource) {
  const error = new Error(`${resource} not found.`)
  error.status = 404
  return error
}

function byId(items, id) {
  return items.find((item) => String(item.id) === String(id))
}

function nextId(items) {
  return items.reduce((largest, item) => Math.max(largest, Number(item.id) || 0), 0) + 1
}

function demoReservation(reservation) {
  const table = byId(getDemoState().tables, reservation.tableId)
  return {
    ...copy(reservation),
    table: table ? copy(table) : null,
  }
}

function demoTable(table) {
  const today = localDateString()
  const state = getDemoState()
  const reservations = state.reservations
    .filter((reservation) => String(reservation.tableId) === String(table.id)
      && reservation.date === today
      && reservation.status !== 'CANCELLED')
    .map(demoReservation)
  const room = (state.rooms || []).find((item) => String(item.id) === String(table.roomId))
  return { ...copy(table), room: room ? copy(room) : null, reservations }
}

function syncTableStatus(tableId) {
  const state = getDemoState()
  const table = byId(state.tables, tableId)
  if (!table) return

  const active = state.reservations.filter((reservation) =>
    String(reservation.tableId) === String(tableId)
    && !['COMPLETED', 'CANCELLED'].includes(reservation.status))
  if (active.some((reservation) => reservation.status === 'SEATED')) {
    table.status = 'OCCUPIED'
  } else if (active.length) {
    table.status = 'RESERVED'
  } else {
    table.status = 'AVAILABLE'
  }
}

function setMenuPrice(item, data) {
  if (data.price !== undefined) {
    item.price = Number(data.price)
    item.priceCents = Math.round(item.price * 100)
  } else if (data.priceCents !== undefined) {
    item.priceCents = Number(data.priceCents)
    item.price = item.priceCents / 100
  }
}

function minutesOfDay(time) {
  const [hours, minutes] = String(time || '').split(':').map(Number)
  return hours * 60 + minutes
}

function tableAvailable(table, date, time, partySize) {
  if (table.capacity < partySize) return false
  const targetTime = minutesOfDay(time)
  return !getDemoState().reservations.some((reservation) => {
    if (reservation.date !== date || String(reservation.tableId) !== String(table.id)
      || reservation.status === 'CANCELLED') return false
    return Math.abs(minutesOfDay(reservation.time) - targetTime) < 120
  })
}

function getDemoWalkInAvailability(durationMinutes, bufferMinutes, walkInLeadMinutes = 60) {
  const now = new Date()
  const bookingEnd = now.getTime() + (durationMinutes + bufferMinutes) * 60_000
  const leadEnd = now.getTime() + walkInLeadMinutes * 60_000
  const reservations = getDemoState().reservations
  const tables = getDemoState().tables
    .filter((table) => table.status === 'AVAILABLE' && !reservations.some((reservation) => {
      if (String(reservation.tableId) !== String(table.id)) return false
      if (reservation.status === 'SEATED') return true
      if (!['PENDING', 'CONFIRMED'].includes(reservation.status)) return false

      const reservationStart = new Date(`${reservation.date}T${reservation.time}:00`).getTime()
      if (!Number.isFinite(reservationStart)) return true
      const reservationEnd = reservationStart + (durationMinutes + bufferMinutes) * 60_000
      const startsWithinLead = reservationStart >= now.getTime() && reservationStart <= leadEnd
      const overlapsBooking = reservationStart < bookingEnd && reservationEnd > now.getTime()
      return startsWithinLead || overlapsBooking
    }))
    .map(({ id, name, capacity }) => ({ id, name, capacity }))

  return { count: tables.length, tables, calculatedAt: now.toISOString() }
}

function localPublicVenue() {
  const state = getDemoState()
  return {
    venue: copy(state.venue),
    menuItems: copy(state.menuItems.filter((item) => item.available)),
    events: copy(state.events.filter((event) => event.published)),
  }
}

export const getVenue = async () => {
  if (isDemoMode()) return { venue: copy(getDemoState().venue) }
  return request('/venue')
}

export const updateVenue = async (data) => {
  if (isDemoMode()) {
    const state = getDemoState()
    state.venue = { ...state.venue, ...data }
    saveDemoState()
    return { venue: copy(state.venue) }
  }
  return request('/venue', { method: 'PUT', body: JSON.stringify(data) })
}

export const getReservations = async () => {
  if (isDemoMode()) {
    return { reservations: copy(getDemoState().reservations.map(demoReservation)) }
  }
  return request('/reservations')
}

export const createReservation = async (data) => {
  if (isDemoMode()) {
    const state = getDemoState()
    const reservation = {
      id: nextId(state.reservations),
      venueId: state.venue.id,
      tableId: data.tableId ?? null,
      guestName: data.guestName || '',
      guestEmail: data.guestEmail || null,
      guestPhone: data.guestPhone || null,
      partySize: Number(data.partySize) || 1,
      date: data.date || localDateString(),
      time: data.time || '18:00',
      status: data.status || 'PENDING',
      notes: data.notes || null,
      createdAt: new Date().toISOString(),
    }
    state.reservations.push(reservation)
    if (reservation.tableId !== null) syncTableStatus(reservation.tableId)
    saveDemoState()
    return { reservation: demoReservation(reservation) }
  }
  return request('/reservations', { method: 'POST', body: JSON.stringify(data) })
}

export const updateReservation = async (id, data) => {
  if (isDemoMode()) {
    const state = getDemoState()
    const reservation = byId(state.reservations, id)
    if (!reservation) throw notFoundError('Reservation')
    const oldTableId = reservation.tableId
    Object.assign(reservation, data)
    if (data.tableId !== undefined) reservation.tableId = data.tableId || null
    if (oldTableId !== null) syncTableStatus(oldTableId)
    if (reservation.tableId !== null) syncTableStatus(reservation.tableId)
    saveDemoState()
    return { reservation: demoReservation(reservation) }
  }
  return request(resourcePath('reservations', id), { method: 'PATCH', body: JSON.stringify(data) })
}

export const deleteReservation = async (id) => {
  if (isDemoMode()) {
    const state = getDemoState()
    const index = state.reservations.findIndex((reservation) => String(reservation.id) === String(id))
    if (index < 0) throw notFoundError('Reservation')
    const [reservation] = state.reservations.splice(index, 1)
    if (reservation.tableId !== null) syncTableStatus(reservation.tableId)
    saveDemoState()
    return { message: 'Reservation deleted.' }
  }
  return request(resourcePath('reservations', id), { method: 'DELETE' })
}

export const getTables = async () => {
  if (isDemoMode()) return { tables: copy(getDemoState().tables.map(demoTable)) }
  return request('/tables')
}

export const getRooms = async () => {
  if (isDemoMode()) {
    const rooms = (getDemoState().rooms || [])
      .filter((room) => !room.archivedAt)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))
    return { rooms: copy(rooms) }
  }
  return request('/rooms')
}

export const getWalkInAvailability = async (venueId, durationMinutes = 120, bufferMinutes = 0) => {
  if (venueId === null || venueId === undefined) {
    throw new Error('A venue is required to check walk-in availability.')
  }
  if (isDemoMode()) return getDemoWalkInAvailability(durationMinutes, bufferMinutes)

  const query = new URLSearchParams({
    durationMinutes: String(durationMinutes),
    bufferMinutes: String(bufferMinutes),
  })
  return request(`/walk-in/availability?${query}`)
}

export const createTable = async (data) => {
  if (isDemoMode()) {
    const state = getDemoState()
    const table = {
      id: nextId(state.tables),
      venueId: state.venue.id,
      name: data.name,
      capacity: Number(data.capacity),
      zone: data.zone || 'Main Floor',
      status: data.status || 'AVAILABLE',
    }
    state.tables.push(table)
    saveDemoState()
    return { table: demoTable(table) }
  }
  return request('/tables', { method: 'POST', body: JSON.stringify(data) })
}

export const updateTable = async (id, data) => {
  if (isDemoMode()) {
    const table = byId(getDemoState().tables, id)
    if (!table) throw notFoundError('Table')
    Object.assign(table, data)
    saveDemoState()
    return { table: demoTable(table) }
  }
  return request(resourcePath('tables', id), { method: 'PATCH', body: JSON.stringify(data) })
}

export const deleteTable = async (id) => {
  if (isDemoMode()) {
    const state = getDemoState()
    const index = state.tables.findIndex((table) => String(table.id) === String(id))
    if (index < 0) throw notFoundError('Table')
    state.tables.splice(index, 1)
    state.reservations.forEach((reservation) => {
      if (String(reservation.tableId) === String(id)) reservation.tableId = null
    })
    saveDemoState()
    return { message: 'Table deleted.' }
  }
  return request(resourcePath('tables', id), { method: 'DELETE' })
}

export const getMenu = async () => {
  if (isDemoMode()) return { menuItems: copy(getDemoState().menuItems) }
  return request('/menu')
}

export const createMenuItem = async (data) => {
  if (isDemoMode()) {
    const state = getDemoState()
    const item = { id: nextId(state.menuItems), venueId: state.venue.id, available: true, ...data }
    setMenuPrice(item, data)
    state.menuItems.push(item)
    saveDemoState()
    return { menuItem: copy(item) }
  }
  return request('/menu', { method: 'POST', body: JSON.stringify(data) })
}

export const updateMenuItem = async (id, data) => {
  if (isDemoMode()) {
    const item = byId(getDemoState().menuItems, id)
    if (!item) throw notFoundError('Menu item')
    Object.assign(item, data)
    setMenuPrice(item, data)
    saveDemoState()
    return { menuItem: copy(item) }
  }
  return request(resourcePath('menu', id), { method: 'PATCH', body: JSON.stringify(data) })
}

export const deleteMenuItem = async (id) => {
  if (isDemoMode()) {
    const items = getDemoState().menuItems
    const index = items.findIndex((item) => String(item.id) === String(id))
    if (index < 0) throw notFoundError('Menu item')
    items.splice(index, 1)
    saveDemoState()
    return { message: 'Menu item deleted.' }
  }
  return request(resourcePath('menu', id), { method: 'DELETE' })
}

export const getEvents = async () => {
  if (isDemoMode()) return { events: copy(getDemoState().events) }
  return request('/events')
}

export const createEvent = async (data) => {
  if (isDemoMode()) {
    const state = getDemoState()
    const event = {
      id: nextId(state.events),
      venueId: state.venue.id,
      published: false,
      ...data,
    }
    if (!event.startsAt && event.date && event.time) {
      event.startsAt = new Date(`${event.date}T${event.time}:00`).toISOString()
    }
    state.events.push(event)
    saveDemoState()
    return { event: copy(event) }
  }
  return request('/events', { method: 'POST', body: JSON.stringify(data) })
}

export const updateEvent = async (id, data) => {
  if (isDemoMode()) {
    const event = byId(getDemoState().events, id)
    if (!event) throw notFoundError('Event')
    Object.assign(event, data)
    if ((data.date || data.time) && event.date && event.time) {
      event.startsAt = new Date(`${event.date}T${event.time}:00`).toISOString()
    }
    saveDemoState()
    return { event: copy(event) }
  }
  return request(resourcePath('events', id), { method: 'PATCH', body: JSON.stringify(data) })
}

export const deleteEvent = async (id) => {
  if (isDemoMode()) {
    const events = getDemoState().events
    const index = events.findIndex((event) => String(event.id) === String(id))
    if (index < 0) throw notFoundError('Event')
    events.splice(index, 1)
    saveDemoState()
    return { message: 'Event deleted.' }
  }
  return request(resourcePath('events', id), { method: 'DELETE' })
}

export const getPublicVenue = async (slug) => {
  if (slug === DEMO_SLUG) return localPublicVenue()
  return request(`/public/${encodeURIComponent(slug)}`, {}, true)
}

export const getPublicAvailability = async (slug, date, partySize) => {
  if (slug === DEMO_SLUG) {
    const size = Number(partySize)
    const now = new Date()
    const slots = DEMO_SLOTS.map((time) => ({
      time,
      available: (date !== localDateString() || minutesOfDay(time) > now.getHours() * 60 + now.getMinutes())
        && getDemoState().tables.some((table) => tableAvailable(table, date, time, size)),
    }))
    return { date, partySize: size, slots }
  }
  const query = new URLSearchParams({ date, partySize: String(partySize) })
  return request(`/public/${encodeURIComponent(slug)}/availability?${query}`, {}, true)
}

export const createPublicReservation = async (slug, data) => {
  if (slug === DEMO_SLUG) {
    const state = getDemoState()
    const partySize = Number(data.partySize)
    if (!data.guestPhone && !data.guestEmail) {
      const error = new Error('Provide a phone number or email address.')
      error.status = 400
      throw error
    }
    const table = [...state.tables]
      .filter((candidate) => tableAvailable(candidate, data.date, data.time, partySize))
      .sort((left, right) => left.capacity - right.capacity || left.name.localeCompare(right.name))[0]
    if (!table) {
      const error = new Error('That time is no longer available. Please choose another slot.')
      error.status = 409
      throw error
    }

    const reservation = {
      id: nextId(state.reservations),
      venueId: state.venue.id,
      tableId: table.id,
      guestName: data.guestName || '',
      guestEmail: data.guestEmail || null,
      guestPhone: data.guestPhone || null,
      partySize,
      date: data.date,
      time: data.time,
      status: partySize <= 6 ? 'CONFIRMED' : 'PENDING',
      notes: data.notes || null,
      createdAt: new Date().toISOString(),
    }
    state.reservations.push(reservation)
    syncTableStatus(table.id)
    saveDemoState()
    return { reservation: demoReservation(reservation), venueName: state.venue.name }
  }

  return request(`/public/${encodeURIComponent(slug)}/reservations`, {
    method: 'POST',
    body: JSON.stringify(data),
  }, true)
}

export const api = {
  get: (path) => request(path),

  post: (path, body) => request(path, {
    method: 'POST',
    body: JSON.stringify(body),
  }),

  patch: (path, body) => request(path, {
    method: 'PATCH',
    body: JSON.stringify(body),
  }),

  delete: (path) => request(path, {
    method: 'DELETE',
  }),
}
