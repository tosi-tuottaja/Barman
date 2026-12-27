export function formatPrice(euros) {
  return Number(euros).toLocaleString('fi-FI', {
    style: 'currency',
    currency: 'EUR',
  })
}
