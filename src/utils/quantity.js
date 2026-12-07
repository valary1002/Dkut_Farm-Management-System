const fractionalUnits = new Set(['kg', 'g', 'litre', 'liters'])

export function getQuantityStep(unit) {
  return fractionalUnits.has(String(unit || '').toLowerCase()) ? 0.1 : 1
}

export function normalizeQuantity(value, unit, stock = Infinity) {
  const step = getQuantityStep(unit)
  const quantity = Number(value)
  const rounded = Math.round((Number.isFinite(quantity) && quantity > 0 ? quantity : step) / step) * step
  return Math.min(stock, Math.max(step, Number(rounded.toFixed(3))))
}