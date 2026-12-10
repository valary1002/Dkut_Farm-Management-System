import React, { useEffect, useRef, useState } from 'react'
import ErrorBoundary from './ErrorBoundary'
import ProduceImage from './ProduceImage'
import { uploadFile } from '../utils/api'

const allowedTypes = new Set(['image/jpeg', 'image/png', 'image/webp'])
const maximumBytes = 3 * 1024 * 1024

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('This file is not a readable image. Choose a JPG, PNG or WebP file.'))
    image.src = url
  })
}

function compressImage(image, type) {
  return new Promise((resolve, reject) => {
    const scale = Math.min(1, 1000 / image.width)
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.width * scale))
    canvas.height = Math.max(1, Math.round(image.height * scale))
    const context = canvas.getContext('2d')
    if (!context) {
      reject(new Error('Your browser could not prepare this image. Try another image.'))
      return
    }
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    const outputType = type === 'image/webp' ? 'image/webp' : 'image/jpeg'
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Unable to compress this image. Try another file.')), outputType, 0.84)
  })
}

function ProduceImageUploaderContent({ image, onChange, onUploadingChange }) {
  const [previewUrl, setPreviewUrl] = useState('')
  const [selectedFile, setSelectedFile] = useState(null)
  const [fileInfo, setFileInfo] = useState(null)
  const [uploading, setUploading] = useState(false)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const previewRef = useRef('')
  const fileInputRef = useRef(null)
  const controllerRef = useRef(null)
  const activeRef = useRef(false)

  useEffect(() => () => {
    activeRef.current = false
    if (controllerRef.current) controllerRef.current.abort()
    if (previewRef.current) URL.revokeObjectURL(previewRef.current)
  }, [])

  const clearPreview = () => {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current)
    previewRef.current = ''
    setPreviewUrl('')
  }

  const cancelReplacement = () => {
    if (controllerRef.current) controllerRef.current.abort()
    controllerRef.current = null
    setUploading(false)
    onUploadingChange(false)
    setSelectedFile(null)
    setFileInfo(null)
    setProgress(0)
    setError('')
    clearPreview()
  }

  const upload = async (file) => {
    if (!file) return
    setError('')
    setSuccess('')
    if (!allowedTypes.has(file.type)) {
      setError('Choose a JPG, PNG or WebP image.')
      return
    }
    if (file.size > maximumBytes) {
      setError('Image must be 3 MB or smaller.')
      return
    }

    if (controllerRef.current) controllerRef.current.abort()
    const controller = new AbortController()
    controllerRef.current = controller
    const sourceUrl = URL.createObjectURL(file)
    setSelectedFile(file)
    setFileInfo({ name: String(file.name || 'produce image'), size: file.size })
    setProgress(0)
    setUploading(true)
    onUploadingChange(true)
    activeRef.current = true
    let compressedUrl = ''

    try {
      const loadedImage = await loadImage(sourceUrl)
      if (loadedImage.width < 64 || loadedImage.height < 64) throw new Error('Image dimensions must be at least 64 by 64 pixels.')
      const compressed = await compressImage(loadedImage, file.type)
      if (controller.signal.aborted) return

      compressedUrl = URL.createObjectURL(compressed)
      if (previewRef.current) URL.revokeObjectURL(previewRef.current)
      previewRef.current = compressedUrl
      setPreviewUrl(compressedUrl)

      const body = new FormData()
      const extension = file.type === 'image/webp' ? 'webp' : file.type === 'image/png' ? 'png' : 'jpg'
      const baseName = String(file.name || 'produce-image').replace(/\.[^.]+$/, '')
      body.append('image', compressed, `${baseName}.${extension}`)
      const response = await uploadFile('/produce/image-upload', body, {
        signal: controller.signal,
        onProgress: setProgress,
      })
      const imageResponse = response?.image || response?.data?.image || response?.data || {}
      const url = (typeof imageResponse === 'string' ? imageResponse : imageResponse?.url || imageResponse?.secure_url) || response?.imageUrl || response?.data?.imageUrl || response?.secure_url || response?.path || null
      const publicId = imageResponse?.publicId || imageResponse?.public_id || response?.imagePublicId || response?.data?.imagePublicId || response?.public_id || null
      if (!url || typeof url !== 'string') throw new Error('The image service returned no image URL. Try again.')

      onChange({ url, publicId })
      setSelectedFile(null)
      setSuccess('Image uploaded successfully.')
      clearPreview()
    } catch (uploadError) {
      if (!uploadError?.isAborted && activeRef.current && !controller.signal.aborted) {
        const message = uploadError?.status === 503
          ? 'Image uploads are not configured on the server. Contact an administrator.'
          : uploadError?.status === 403
            ? 'Your account is not permitted to upload produce images.'
            : uploadError?.message || 'Image upload failed. Try again.'
        setError(message)
      }
    } finally {
      URL.revokeObjectURL(sourceUrl)
      if (activeRef.current && controllerRef.current === controller) {
        setUploading(false)
        onUploadingChange(false)
        controllerRef.current = null
      }
      if (controller.signal.aborted && compressedUrl && previewRef.current !== compressedUrl) URL.revokeObjectURL(compressedUrl)
    }
  }

  const chooseFile = (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (file) upload(file)
  }

  const removeImage = () => {
    cancelReplacement()
    onChange({ url: null, publicId: null })
    setSuccess('Image removed from this produce form.')
  }

  const displayImage = previewUrl
    ? { name: fileInfo?.name || 'Produce preview', image: { url: previewUrl } }
    : image?.url
      ? { name: 'Current produce', image: { url: image.url, publicId: image.publicId } }
      : null
  const formatSize = (size) => size < 1024 * 1024 ? `${Math.max(1, Math.round(size / 1024))} KB` : `${(size / (1024 * 1024)).toFixed(2)} MB`

  return (
    <div className="produce-uploader" aria-busy={uploading}>
      <label className="produce-field-label" htmlFor="produce-image-file">Produce image</label>
      <input ref={fileInputRef} id="produce-image-file" type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={chooseFile} disabled={uploading} aria-describedby="produce-image-status" />
      {displayImage ? <ProduceImage produce={displayImage} alt={previewUrl ? 'Selected produce preview' : 'Current produce'} className="produce-uploader__preview" aspectRatio="3 / 2" /> : <ProduceImage produce={null} alt="No produce selected" className="produce-uploader__preview" aspectRatio="3 / 2" />}
      {fileInfo && <p className="produce-uploader__meta" title={fileInfo.name}>{fileInfo.name} · {formatSize(fileInfo.size)}</p>}
      <div className="produce-uploader__actions">
        <button type="button" className="semantic-button semantic-button--outline" onClick={() => fileInputRef.current && fileInputRef.current.click()} disabled={uploading}>{image?.url ? 'Change image' : 'Choose image'}</button>
        {image?.url && <button type="button" className="semantic-button semantic-button--danger-outline" onClick={removeImage}>Remove image</button>}
      </div>
      {uploading && <div>
        <div className="mb-1 flex items-center gap-2 text-sm text-t-text" role="status"><span className="h-4 w-4 animate-spin rounded-full border-2 border-t-border border-t-t-primary" aria-hidden="true" />Uploading image: {progress}%</div>
        <progress className="h-2 w-full accent-primary-700" max="100" value={progress} aria-label={`Image upload ${progress}% complete`} />
      </div>}
      {error && <p id="produce-image-status" className="text-sm text-t-danger" role="alert">{error}</p>}
      {!error && success && <p id="produce-image-status" className="text-sm text-t-success" role="status">{success}</p>}
      {error && selectedFile && !uploading && <button type="button" className="semantic-button semantic-button--outline" onClick={() => upload(selectedFile)}>Try again</button>}
      {(uploading || previewUrl) && <button type="button" className="semantic-button semantic-button--outline" onClick={cancelReplacement}>{uploading ? 'Cancel upload' : 'Cancel replacement'}</button>}
      {error && image?.url && <p className="text-xs text-t-muted">The existing image is still saved. The failed replacement did not change it.</p>}
    </div>
  )
}

export default function ProduceImageUploader(props) {
  return (
    <ErrorBoundary message="Something went wrong with the image. Your form is safe. Retry to continue." onReset={() => props.onUploadingChange(false)}>
      <ProduceImageUploaderContent {...props} />
    </ErrorBoundary>
  )
}