function normalizeImageUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return null
  const candidate = value.trim()
  if (/^data:/i.test(candidate)) return null
  if (/^[a-z]:[\\/]/i.test(candidate) || /^\\\\/.test(candidate)) return null
  if (/^blob:/i.test(candidate)) return candidate
  if (/^\/\//.test(candidate)) return `https:${candidate}`
  if (/^https?:\/\//i.test(candidate)) {
    try {
      const url = new URL(candidate)
      if (url.protocol === 'http:') url.protocol = 'https:'
      return url.toString()
    } catch (error) {
      return null
    }
  }

  const apiUrl = String(process.env.REACT_APP_API_URL || '').trim()
  if (!apiUrl) return null
  try {
    const apiOrigin = new URL(apiUrl, typeof window === 'undefined' ? 'https://localhost' : window.location.origin).origin
    const url = new URL(candidate.startsWith('/') ? candidate : `/${candidate}`, `${apiOrigin}/`)
    if (url.protocol === 'http:' && !/localhost|127\.0\.0\.1/i.test(url.hostname)) url.protocol = 'https:'
    return url.toString()
  } catch (error) {
    return null
  }
}

export function getProduceImage(produce, variant = 'thumbnail') {
  if (!produce || typeof produce !== 'object') return null
  const firstLegacyImage = Array.isArray(produce.images) ? produce.images[0] : null
  const candidates = [
    produce.image && typeof produce.image === 'object' ? produce.image.url || produce.image.secure_url : produce.image,
    produce.imageUrl,
    firstLegacyImage && typeof firstLegacyImage === 'object' ? firstLegacyImage.url || firstLegacyImage.secure_url : firstLegacyImage,
    produce.photo && typeof produce.photo === 'object' ? produce.photo.url || produce.photo.secure_url : produce.photo,
    produce.picture && typeof produce.picture === 'object' ? produce.picture.url || produce.picture.secure_url : produce.picture,
    produce.secure_url,
  ]
  const source = candidates.map(normalizeImageUrl).find(Boolean)
  if (!source || !source.includes('res.cloudinary.com') || !source.includes('/image/upload/')) return source || null

  const transformations = variant === 'detail' ? 'f_auto,q_auto,w_1200' : 'f_auto,q_auto,w_400,h_300,c_fill'
  return source.replace('/image/upload/', `/image/upload/${transformations}/`)
}