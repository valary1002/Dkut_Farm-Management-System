const fs = require('fs')
const path = require('path')
const dotenv = require('dotenv')
const mongoose = require('mongoose')

dotenv.config({ path: path.resolve(__dirname, '../.env') })

function firstString(values) {
  return values.find((value) => typeof value === 'string' && value.trim())?.trim() || null
}

function imageValues(produce) {
  const firstLegacyImage = Array.isArray(produce.images) ? produce.images[0] : null
  return [
    produce.image && typeof produce.image === 'object' ? produce.image.url || produce.image.secure_url : produce.image,
    produce.imageUrl,
    firstLegacyImage && typeof firstLegacyImage === 'object' ? firstLegacyImage.url || firstLegacyImage.secure_url : firstLegacyImage,
    produce.photo && typeof produce.photo === 'object' ? produce.photo.url || produce.photo.secure_url : produce.photo,
    produce.picture && typeof produce.picture === 'object' ? produce.picture.url || produce.picture.secure_url : produce.picture,
    produce.secure_url,
  ]
}

function publicIdFor(produce) {
  const firstLegacyImage = Array.isArray(produce.images) ? produce.images[0] : null
  return firstString([
    produce.image?.publicId,
    produce.image?.public_id,
    produce.imagePublicId,
    firstLegacyImage?.publicId,
    firstLegacyImage?.public_id,
  ])
}

function secureRemoteUrl(value) {
  if (typeof value !== 'string' || !/^https?:\/\//i.test(value.trim())) return null
  try {
    const url = new URL(value.trim())
    if (!['http:', 'https:'].includes(url.protocol)) return null
    url.protocol = 'https:'
    return url.toString()
  } catch (error) {
    return null
  }
}

function cloudinaryUrl(publicId) {
  const cloudName = String(process.env.CLOUDINARY_CLOUD_NAME || '').trim()
  if (!publicId || !cloudName) return null
  const encodedId = publicId.split('/').map(encodeURIComponent).join('/')
  return `https://res.cloudinary.com/${encodeURIComponent(cloudName)}/image/upload/${encodedId}`
}

function localPathExists(value) {
  if (typeof value !== 'string') return false
  const candidate = value.trim()
  if (!candidate || /^https?:\/\//i.test(candidate)) return false
  if (!path.isAbsolute(candidate) && !/^[a-z]:[\\/]|^uploads[\\/]|^\/uploads[\\/]/i.test(candidate)) return false
  try {
    const absolute = path.isAbsolute(candidate) ? candidate : path.resolve(__dirname, '..', candidate.replace(/^\/+/, ''))
    return fs.existsSync(absolute)
  } catch (error) {
    return false
  }
}

function describe(produce) {
  const imageValue = firstString(imageValues(produce)) || '(no URL)'
  const safeImageValue = /^data:/i.test(imageValue) ? '[base64 image value]' : imageValue.length > 200 ? `${imageValue.slice(0, 200)}...` : imageValue
  return `${String(produce._id)} | ${String(produce.name || 'Unnamed produce')} | ${safeImageValue} | publicId=${publicIdFor(produce) || '(none)'}`
}

async function main() {
  const applyChanges = process.argv.includes('--apply')
  const uri = String(process.env.MONGODB_URI || process.env.MONGO_URI || '').trim()
  if (!/^mongodb(?:\+srv)?:\/\//i.test(uri) || /<[^>]+>/.test(uri)) {
    throw new Error('Set MONGODB_URI (or MONGO_URI) in backend/.env before running this migration.')
  }

  await mongoose.connect(uri, {
    dbName: String(process.env.MONGODB_DB || 'dkut_farm').trim(),
    serverSelectionTimeoutMS: 10000,
  })

  try {
    const collection = mongoose.connection.db.collection('produce')
    const cursor = collection.find({})
    const needsUpload = []
    const localFilesPresent = []
    let scanned = 0
    let fixed = 0
    let unchanged = 0

    for await (const produce of cursor) {
      scanned += 1
      const publicId = publicIdFor(produce)
      const currentUrl = firstString(imageValues(produce))
      const url = secureRemoteUrl(currentUrl) || cloudinaryUrl(publicId)
      if (!url) {
        const pathValue = currentUrl || publicId
        if (pathValue && localPathExists(pathValue)) localFilesPresent.push(describe(produce))
        else needsUpload.push(describe(produce))
        continue
      }

      const canonicalImage = { url, publicId: publicId || null }
      if (produce.image?.url === url && (produce.image?.publicId || null) === canonicalImage.publicId && produce.imageUrl === url) {
        unchanged += 1
        continue
      }

      fixed += 1
      if (applyChanges) {
        await collection.updateOne(
          { _id: produce._id },
          { $set: { image: canonicalImage, imageUrl: url, imagePublicId: canonicalImage.publicId } }
        )
      }
    }

    console.log(`Mode: ${applyChanges ? 'APPLY' : 'DRY RUN'}`)
    console.log(`Documents scanned: ${scanned}`)
    console.log(`${applyChanges ? 'Documents updated' : 'Documents that would be updated'}: ${fixed}`)
    console.log(`Already canonical: ${unchanged}`)
    console.log(`Images needing re-upload: ${needsUpload.length}`)
    needsUpload.forEach((entry) => console.log(`RE-UPLOAD: ${entry}`))
    console.log(`Local files found on this machine (not migrated): ${localFilesPresent.length}`)
    localFilesPresent.forEach((entry) => console.log(`LOCAL FILE: ${entry}`))
    console.log('Legacy fields were preserved; no documents or image values were deleted.')
    if (!applyChanges) console.log('Review the report, then run with --apply to write canonical image fields.')
  } finally {
    await mongoose.disconnect()
  }
}

main().catch((error) => {
  console.error('Produce image migration failed:', error?.name || 'Error')
  process.exitCode = 1
})