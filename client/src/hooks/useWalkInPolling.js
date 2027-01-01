import { useCallback, useEffect, useRef, useState } from 'react'
import { getWalkInAvailability } from '../api'

export function useWalkInPolling(venueId, durationMinutes = 120, bufferMinutes = 0) {
  const key = `${venueId ?? ''}:${durationMinutes}:${bufferMinutes}`
  const [availability, setAvailability] = useState({
    key: null,
    count: null,
    loading: false,
    error: '',
  })
  const requestId = useRef(0)

  const refresh = useCallback(async () => {
    if (venueId === null || venueId === undefined || document.hidden) return

    const currentRequestId = ++requestId.current
    setAvailability((current) => ({
      key,
      count: current.key === key ? current.count : null,
      loading: true,
      error: '',
    }))
    try {
      const result = await getWalkInAvailability(venueId, durationMinutes, bufferMinutes)
      if (currentRequestId === requestId.current) {
        setAvailability({ key, count: result.count, loading: false, error: '' })
      }
    } catch (requestError) {
      if (currentRequestId === requestId.current) {
        setAvailability((current) => ({
          key,
          count: current.key === key ? current.count : null,
          loading: false,
          error: requestError.message || 'Unable to load walk-in availability.',
        }))
      }
    }
  }, [venueId, durationMinutes, bufferMinutes, key])

  useEffect(() => {
    let intervalId
    let initialFetchId

    function stopPolling() {
      if (intervalId !== undefined) {
        window.clearInterval(intervalId)
        intervalId = undefined
      }
    }

    function startPolling() {
      if (intervalId === undefined) {
        intervalId = window.setInterval(() => {
          if (!document.hidden) refresh()
        }, 45_000)
      }
    }

    function handleVisibilityChange() {
      if (document.hidden) {
        stopPolling()
      } else {
        refresh()
        startPolling()
      }
    }

    if (venueId !== null && venueId !== undefined) {
      if (!document.hidden) {
        initialFetchId = window.setTimeout(refresh, 0)
        startPolling()
      }
      document.addEventListener('visibilitychange', handleVisibilityChange)
    }

    return () => {
      if (initialFetchId !== undefined) window.clearTimeout(initialFetchId)
      stopPolling()
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      requestId.current += 1
    }
  }, [venueId, refresh])

  const currentAvailability = availability.key === key
    ? availability
    : { count: null, loading: false, error: '' }
  return { ...currentAvailability, refresh }
}
