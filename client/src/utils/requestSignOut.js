export const SIGN_OUT_REQUEST_EVENT = 'barman:request-sign-out'

export function requestSignOut(onConfirm, confirmLabel) {
  if (typeof onConfirm !== 'function') {
    throw new TypeError('requestSignOut requires an onConfirm function.')
  }
  if (typeof confirmLabel !== 'string' || !confirmLabel) {
    throw new TypeError('requestSignOut requires a confirmation label.')
  }

  window.dispatchEvent(new CustomEvent(SIGN_OUT_REQUEST_EVENT, {
    detail: { onConfirm, confirmLabel },
  }))
}
