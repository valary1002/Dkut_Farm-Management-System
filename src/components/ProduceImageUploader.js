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
  const [uploading, setUploading] = useState(false)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const previewRef = useRef('')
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
    const objectUrl = URL.createObjectURL(file)
    if (previewRef.current) URL.revokeObjectURL(previewRef.current)
    previewRef.current = objectUrl
    setPreviewUrl(objectUrl)
    setSelectedFile(file)
    setProgress(0)
    setUploading(true)
    onUploadingChange(true)
    activeRef.current = true

    try {
      const loadedImage = await loadImage(objectUrl)
      if (loadedImage.width < 64 || loadedImage.height < 64) throw new Error('Image dimensions must be at least 64 by 64 pixels.')
      const compressed = await compressImage(loadedImage, file.type)
      if (controller.signal.aborted) return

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
      if (activeRef.current && controllerRef.current === controller) {
        setUploading(false)
        onUploadingChange(false)
        controllerRef.current = null
      }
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

  const currentImage = image?.url ? { name: 'Current produce image', image: { url: image.url, publicId: image.publicId } } : null

  return (
    <div className="space-y-3" aria-busy={uploading}>
      <label className="block text-sm font-semibold text-gray-800 dark:text-gray-100">
        Produce image (JPG, PNG or WebP; up to 3 MB)
        <input type="file" accept="image/jpeg,image/png,image/webp" className="dkut-field mt-1 block w-full px-3 py-2 font-normal" onChange={chooseFile} disabled={uploading} aria-describedby="produce-image-status" />
      </label>
      {previewUrl ? <img src={previewUrl} alt="Selected produce preview" className="h-36 w-52 rounded-lg object-cover" /> : currentImage ? <ProduceImage produce={currentImage} alt="Current produce preview" className="h-36 w-52 rounded-lg" /> : <ProduceImage produce={null} alt="No produce selected" className="h-36 w-52 rounded-lg" />}
      {uploading && <div>
        <div className="mb-1 flex items-center gap-2 text-sm text-gray-700 dark:text-gray-200" role="status"><span className="h-4 w-4 animate-spin rounded-full border-2 border-primary-200 border-t-primary-700" aria-hidden="true" />Uploading image: {progress}%</div>
        <progress className="h-2 w-full accent-primary-700" max="100" value={progress} aria-label={`Image upload ${progress}% complete`} />
      </div>}
      {error && <p id="produce-image-status" className="text-sm text-red-700 dark:text-red-300" role="alert">{error}</p>}
      {!error && success && <p id="produce-image-status" className="text-sm text-green-700 dark:text-green-300" role="status">{success}</p>}
      {error && selectedFile && !uploading && <button type="button" className="mr-2 rounded-lg border px-3 py-2 text-sm font-semibold" onClick={() => upload(selectedFile)}>Try again</button>}
      {(uploading || previewUrl) && <button type="button" className="mr-2 rounded-lg border px-3 py-2 text-sm font-semibold" onClick={cancelReplacement}>{uploading ? 'Cancel upload' : 'Cancel replacement'}</button>}
      {image?.url && <button type="button" className="rounded-lg border border-red-300 px-3 py-2 text-sm font-semibold text-red-700 dark:border-red-800 dark:text-red-300" onClick={removeImage}>Remove image</button>}
      {error && image?.url && <p className="text-xs text-gray-500 dark:text-gray-400">The existing image is still saved. The failed replacement did not change it.</p>}
    </div>
  )
}

export default function ProduceImageUploader(props) {
  return (
    <ErrorBoundary message="Something went wrong with the image. Your form is safe. Try again." onReset={() => props.onUploadingChange(false)}>
      <ProduceImageUploaderContent {...props} />
    </ErrorBoundary>
  )
}