export function readProduceFormChange(event) {
  if (!event || !event.target) return null
  const { name, value, type, checked } = event.target
  if (!name) return null
  return { name, value: type === 'checkbox' ? checked : value }
}