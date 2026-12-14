const DELIVERY_LOCATIONS = Object.freeze({
  INSIDE_UNIVERSITY: 'Inside the University',
  GATE_A: 'Gate A',
  GATE_B: 'Gate B',
  BOMA: 'Boma',
  JUTMA: 'JUTMA',
  EMBASSY: 'Embassy',
  KAHAWA: 'Kahawa',
  NYARIBO: 'Nyaribo',
})

const UNIVERSITY_BUILDINGS = Object.freeze({
  RC: 'RC – Resource Centre',
  SOE: 'SOE – School of Engineering',
  SOB: 'SOB – School of Business',
})

function validateDeliveryLocation(location, building) {
  if (!Object.prototype.hasOwnProperty.call(DELIVERY_LOCATIONS, location || '')) {
    return { error: 'Select a valid delivery location' }
  }
  if (location === 'INSIDE_UNIVERSITY') {
    if (!Object.prototype.hasOwnProperty.call(UNIVERSITY_BUILDINGS, building || '')) {
      return { error: 'Select a valid university building or delivery point' }
    }
    return {
      deliveryLocation: location,
      deliveryBuilding: building,
      deliveryDestination: `${DELIVERY_LOCATIONS[location]} – ${UNIVERSITY_BUILDINGS[building]}`,
    }
  }
  if (building !== undefined && building !== null && building !== '') {
    return { error: 'A university building can only be selected for Inside the University' }
  }
  return { deliveryLocation: location, deliveryBuilding: null, deliveryDestination: DELIVERY_LOCATIONS[location] }
}

module.exports = { DELIVERY_LOCATIONS, UNIVERSITY_BUILDINGS, validateDeliveryLocation }