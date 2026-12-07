import React, { useEffect, useRef, useState } from 'react'

const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const MAX_FILE_SIZE = 2 * 1024 * 1024

export function AvatarImage({ src, name, alt = '', className = '', fallbackClassName = '' }) {
  const [failed, setFailed] = useState(false)

  useEffect(() => setFailed(false), [src])

  const initials = String(name || 'DK').trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || 'DK'
  if (!src || failed) return <span className={fallbackClassName} aria-label={`${initials} profile initials`}>{initials}</span>
  return <img className={className} src={src} alt={alt} onError={() => setFailed(true)} />
}

function validateFile(file) {
  if (!ACCEPTED_TYPES.includes(file.type)) return 'Choose a JPEG, PNG or WebP photo.'
  if (file.size > MAX_FILE_SIZE) return 'Choose a photo that is 2 MB or smaller.'
  return ''
}

export async function resizeAvatarImage(file) {
  let bitmap
  let objectUrl
  try {
    if (typeof createImageBitmap === 'function') {
      bitmap = await createImageBitmap(file)
    } else {
      objectUrl = URL.createObjectURL(file)
      bitmap = await new Promise((resolve, reject) => {
        const image = new Image()
        image.onload = () => resolve(image)
        image.onerror = () => reject(new Error('This image could not be opened. Try another photo.'))
        image.src = objectUrl
      })
    }

    const scale = Math.min(1, 512 / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Photo resizing is not supported in this browser.')
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.84))
    if (!blob) return file
    const filename = file.name.replace(/\.[^.]+$/, '') || 'profile-photo'
    return new File([blob], `${filename}.webp`, { type: 'image/webp', lastModified: Date.now() })
  } finally {
    if (bitmap && typeof bitmap.close === 'function') bitmap.close()
    if (objectUrl) URL.revokeObjectURL(objectUrl)
  }
}

export default function AvatarUploader({
  avatarUrl = '',
  name = '',
  onUpload,
  onRemove,
  onFileSelected,
  disabled = false,
  deferred = false,
  compact = false,
}) {
  const chooseRef = useRef(null)
  const cameraRef = useRef(null)
  const previewRef = useRef('')
  const [preview, setPreview] = useState('')
  const [uploading, setUploading] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  useEffect(() => () => {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current)
  }, [])

  const handleFile = async (event) => {
    const input = event.currentTarget
    const file = input.files?.[0]
    if (!file) return
    setError('')
    setNotice('')
    const validationMessage = validateFile(file)
    if (validationMessage) {
      setError(validationMessage)
      input.value = ''
      return
    }

    const nextPreview = URL.createObjectURL(file)
    if (previewRef.current) URL.revokeObjectURL(previewRef.current)
    previewRef.current = nextPreview
    setPreview(nextPreview)

    if (deferred) {
      if (onFileSelected) onFileSelected(file)
      setNotice('Photo selected. It will upload after your account is created.')
      input.value = ''
      return
    }

    if (!onUpload) {
      setError('Photo upload is unavailable. Please try again later.')
      input.value = ''
      return
    }
    setUploading(true)
    try {
      const resized = await resizeAvatarImage(file)
      await onUpload(resized)
      setPreview('')
      if (previewRef.current) URL.revokeObjectURL(previewRef.current)
      previewRef.current = ''
      setNotice('Profile photo updated.')
    } catch (uploadError) {
      setError(uploadError.message || 'Photo upload failed. Please try again.')
    } finally {
      setUploading(false)
      input.value = ''
    }
  }

  const handleRemove = async () => {
    if (!onRemove) return
    setError('')
    setNotice('')
    setUploading(true)
    try {
      await onRemove()
      setPreview('')
      if (previewRef.current) URL.revokeObjectURL(previewRef.current)
      previewRef.current = ''
      if (onFileSelected) onFileSelected(null)
      setNotice('Profile photo removed.')
    } catch (removeError) {
      setError(removeError.message || 'Photo could not be removed. Please try again.')
    } finally {
      setUploading(false)
    }
  }

  const imageSrc = preview || avatarUrl
  const status = uploading ? 'Uploading photo…' : notice

  return (
    <div className={`avatar-uploader${compact ? ' avatar-uploader--compact' : ''}`} aria-busy={uploading}>
      <div className="avatar-uploader__preview">
        <AvatarImage
          src={imageSrc}
          name={name}
          alt={name ? `${name}'s profile` : 'Profile photo preview'}
          className="avatar-uploader__image"
          fallbackClassName="avatar-uploader__fallback"
        />
        {uploading && <span className="avatar-uploader__spinner" aria-label="Uploading" />}
      </div>
      <div className="avatar-uploader__actions">
        <button
          type="button"
          className="avatar-uploader__button"
          disabled={disabled || uploading}
          onClick={() => chooseRef.current?.click()}
          aria-label={compact ? 'Change photo' : undefined}
        >
          {compact ? <span aria-hidden="true">📷</span> : uploading ? 'Uploading…' : avatarUrl || preview ? 'Change photo' : 'Add photo'}
        </button>
        {!deferred && onRemove && (avatarUrl || preview) && (
          <button type="button" className="avatar-uploader__remove" disabled={disabled || uploading} onClick={handleRemove}>Remove photo</button>
        )}
        {deferred && (
          <button type="button" className="avatar-uploader__remove" disabled={disabled || uploading} onClick={() => {
            setPreview('')
            setError('')
            if (onFileSelected) onFileSelected(null)
            if (previewRef.current) URL.revokeObjectURL(previewRef.current)
            previewRef.current = ''
            if (chooseRef.current) chooseRef.current.value = ''
            if (cameraRef.current) cameraRef.current.value = ''
            setNotice('You can add a photo later from your profile.')
          }}>Skip for now</button>
        )}
        <button type="button" className="avatar-uploader__camera" disabled={disabled || uploading} onClick={() => cameraRef.current?.click()}>Take photo</button>
      </div>
      <input ref={chooseRef} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" aria-label="Choose a profile photo" onChange={handleFile} />
      <input ref={cameraRef} type="file" accept="image/jpeg,image/png,image/webp" capture="user" className="sr-only" aria-label="Take a profile photo" onChange={handleFile} />
      {status && <p className="avatar-uploader__status" role="status">{status}</p>}
      {error && <p className="avatar-uploader__error" role="alert">{error}</p>}
    </div>
  )
}
