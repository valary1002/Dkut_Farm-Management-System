export const DELIVERY_LOCATIONS = [
  { value: 'INSIDE_UNIVERSITY', label: 'Inside the University' },
  { value: 'GATE_A', label: 'Gate A' },
  { value: 'GATE_B', label: 'Gate B' },
  { value: 'BOMA', label: 'Boma' },
  { value: 'JUTMA', label: 'JUTMA' },
  { value: 'EMBASSY', label: 'Embassy' },
  { value: 'KAHAWA', label: 'Kahawa' },
  { value: 'NYARIBO', label: 'Nyaribo' },
]

export const UNIVERSITY_BUILDINGS = [
  { value: 'RC', label: 'RC – Resource Centre' },
  { value: 'SOE', label: 'SOE – School of Engineering' },
  { value: 'SOB', label: 'SOB – School of Business' },
]

export function getDeliveryDestination(order) {
  if (!order) return ''
  if (order.deliveryDestination) return order.deliveryDestination
  if (order.deliveryLocation) {
    const location = DELIVERY_LOCATIONS.find((item) => item.value === order.deliveryLocation)
    if (location?.value === 'INSIDE_UNIVERSITY') {
      const building = UNIVERSITY_BUILDINGS.find((item) => item.value === order.deliveryBuilding)
      if (building) return `${location.label} – ${building.label}`
    }
    if (location) return location.label
  }
  return order.deliveryAddress || ''
}

export function getSavedDeliverySelection(user) {
  if (!user) return { deliveryLocation: '', deliveryBuilding: '' }
  let deliveryLocation = user.deliveryLocation || ''
  let deliveryBuilding = user.deliveryBuilding || ''
  const savedAddress = String(user.deliveryAddress || '').toLowerCase()

  if (!deliveryLocation && savedAddress) {
    const match = DELIVERY_LOCATIONS.find((item) => savedAddress.includes(item.label.toLowerCase()))
    deliveryLocation = match?.value || ''
  }
  if (!deliveryBuilding && deliveryLocation === 'INSIDE_UNIVERSITY' && savedAddress) {
    const match = UNIVERSITY_BUILDINGS.find((item) => savedAddress.includes(item.value.toLowerCase()))
    deliveryBuilding = match?.value || ''
  }
  return { deliveryLocation, deliveryBuilding }
}