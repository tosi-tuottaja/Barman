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

export const getVenue = () => request('/venue')
export const updateVenue = (data) => request('/venue', {
  method: 'PUT',
  body: JSON.stringify(data),
})

export const getReservations = () => request('/reservations')
export const createReservation = (data) => request('/reservations', {
  method: 'POST',
  body: JSON.stringify(data),
})
export const updateReservation = (id, data) => request(resourcePath('reservations', id), {
  method: 'PATCH',
  body: JSON.stringify(data),
})
export const deleteReservation = (id) => request(resourcePath('reservations', id), {
  method: 'DELETE',
})

export const getTables = () => request('/tables')
export const createTable = (data) => request('/tables', {
  method: 'POST',
  body: JSON.stringify(data),
})
export const updateTable = (id, data) => request(resourcePath('tables', id), {
  method: 'PATCH',
  body: JSON.stringify(data),
})
export const deleteTable = (id) => request(resourcePath('tables', id), {
  method: 'DELETE',
})

export const getMenu = () => request('/menu')
export const createMenuItem = (data) => request('/menu', {
  method: 'POST',
  body: JSON.stringify(data),
})
export const updateMenuItem = (id, data) => request(resourcePath('menu', id), {
  method: 'PATCH',
  body: JSON.stringify(data),
})
export const deleteMenuItem = (id) => request(resourcePath('menu', id), {
  method: 'DELETE',
})

export const getEvents = () => request('/events')
export const createEvent = (data) => request('/events', {
  method: 'POST',
  body: JSON.stringify(data),
})
export const updateEvent = (id, data) => request(resourcePath('events', id), {
  method: 'PATCH',
  body: JSON.stringify(data),
})
export const deleteEvent = (id) => request(resourcePath('events', id), {
  method: 'DELETE',
})

export const getPublicVenue = (slug) => request(`/public/${encodeURIComponent(slug)}`, {}, true)
export const getPublicAvailability = (slug, date, partySize) => {
  const query = new URLSearchParams({ date, partySize: String(partySize) })
  return request(`/public/${encodeURIComponent(slug)}/availability?${query}`, {}, true)
}
export const createPublicReservation = (slug, data) => request(`/public/${encodeURIComponent(slug)}/reservations`, {
  method: 'POST',
  body: JSON.stringify(data),
}, true)

export const api = {
  get: (path) => request(path),

  post: (path, body) => request(path, {
    method: 'POST',
    body: JSON.stringify(body)
  }),

  patch: (path, body) => request(path, {
    method: 'PATCH',
    body: JSON.stringify(body)
  }),

  delete: (path) => request(path, {
    method: 'DELETE'
  })
}