import { useEffect, useRef, useState } from 'react'
import { useLanguage } from '../context/useLanguage'
import { SIGN_OUT_REQUEST_EVENT } from '../utils/requestSignOut'

export default function ConfirmSignOutModal() {
  const { t } = useLanguage()
  const [request, setRequest] = useState(null)
  const cancelButtonRef = useRef(null)

  useEffect(() => {
    function handleRequest(event) {
      setRequest({
        onConfirm: event.detail.onConfirm,
        confirmLabel: event.detail.confirmLabel,
      })
    }

    window.addEventListener(SIGN_OUT_REQUEST_EVENT, handleRequest)
    return () => window.removeEventListener(SIGN_OUT_REQUEST_EVENT, handleRequest)
  }, [])

  useEffect(() => {
    if (!request) return undefined

    cancelButtonRef.current?.focus()

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        event.preventDefault()
        setRequest(null)
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [request])

  if (!request) return null

  function confirmSignOut() {
    const { onConfirm } = request
    setRequest(null)
    onConfirm()
  }

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) setRequest(null)
      }}
    >
      <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="sign-out-title">
        <div className="modal-heading">
          <div>
            <span className="eyebrow">{t('signOut.eyebrow')}</span>
            <h2 id="sign-out-title">{t('signOut.title')}</h2>
          </div>
        </div>
        <p>{t('signOut.description')}</p>
        <div className="form-actions">
          <button
            ref={cancelButtonRef}
            className="button button-secondary"
            type="button"
            onClick={() => setRequest(null)}
          >
            {t('common.cancel')}
          </button>
          <button className="button button-primary" type="button" onClick={confirmSignOut}>
            {request.confirmLabel}
          </button>
        </div>
      </section>
    </div>
  )
}
