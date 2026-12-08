function firstString(values) {
  return values.find((value) => typeof value === 'string' && value.trim())?.trim() || null
}

function imageCandidates(produce = {}) {
  if (!produce || typeof produce !== 'object') produce = {}
  const image = produce.image
  const firstLegacyImage = Array.isArray(produce.images) ? produce.images[0] : null
  return [
    image && typeof image === 'object' ? image.url || image.secure_url : image,
    produce.imageUrl,
    firstLegacyImage && typeof firstLegacyImage === 'object' ? firstLegacyImage.url || firstLegacyImage.secure_url : firstLegacyImage,
    produce.photo && typeof produce.photo === 'object' ? produce.photo.url || produce.photo.secure_url : produce.photo,
    produce.picture && typeof produce.picture === 'object' ? produce.picture.url || produce.picture.secure_url : produce.picture,
    produce.secure_url,
  ]
}

function normalizeImageUrl(value) {
  if (!value || typeof value !== 'string') return null
  const candidate = value.trim()
  if (/^data:/i.test(candidate) || /^[a-z]:[\\/]/i.test(candidate)) return null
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

  const base = String(process.env.API_PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || '').replace(/\/+$/, '')
  if (!base || candidate.startsWith('#')) return null
  try {
    const url = new URL(candidate.startsWith('/') ? candidate : `/${candidate}`, `${base}/`)
    if (url.protocol === 'http:' && !/localhost|127\.0\.0\.1/i.test(url.hostname)) url.protocol = 'https:'
    return url.toString()
  } catch (error) {
    return null
  }
}

function resolveImageUrl(produce) {
  const candidates = imageCandidates(produce)
  const directUrl = firstString(candidates.map(normalizeImageUrl))
  if (directUrl) return directUrl

  const publicId = firstString([
    produce?.image?.publicId,
    produce?.image?.public_id,
    produce?.imagePublicId,
    produce?.images?.[0]?.publicId,
    produce?.images?.[0]?.public_id,
  ])
  const cloudName = String(process.env.CLOUDINARY_CLOUD_NAME || '').trim()
  if (!publicId || !cloudName) return null
  const encodedId = publicId.split('/').map(encodeURIComponent).join('/')
  return `https://res.cloudinary.com/${encodeURIComponent(cloudName)}/image/upload/${encodedId}`
}

function resolveImagePublicId(produce = {}) {
  if (!produce || typeof produce !== 'object') produce = {}
  return firstString([
    produce.image?.publicId,
    produce.image?.public_id,
    produce.imagePublicId,
    produce.images?.[0]?.publicId,
    produce.images?.[0]?.public_id,
  ])
}

module.exports = { imageCandidates, normalizeImageUrl, resolveImagePublicId, resolveImageUrl }