const fractionalUnits = new Set(['kg', 'g', 'litre', 'liters'])

function isValidQuantity(value, unit, allowZero = false) {
  const quantity = Number(value)
  if (!Number.isFinite(quantity) || quantity < 0 || (!allowZero && quantity === 0)) return false
  if (!fractionalUnits.has(String(unit || '').toLowerCase())) return Number.isInteger(quantity)
  return Math.abs(quantity * 1000 - Math.round(quantity * 1000)) < 1e-8
}

module.exports = { isValidQuantity }