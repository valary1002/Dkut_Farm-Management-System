import React, { useEffect, useState } from 'react'
import { getProduceImage } from '../utils/produceImages'

export default function ProduceImage({ produce, alt, variant = 'thumbnail', className = '', aspectRatio = '4 / 3' }) {
  const source = getProduceImage(produce, variant)
  const [loaded, setLoaded] = useState(false)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    setLoaded(false)
    setFailed(false)
  }, [source])

  const imageSource = failed ? null : source

  return (
    <span className={`relative block overflow-hidden ${className}`} style={{ aspectRatio }}>
      {imageSource && !loaded && <span className="absolute inset-0 animate-pulse bg-gray-100 dark:bg-gray-700" aria-hidden="true" />}
      {imageSource ? <img
        src={imageSource}
        alt={alt || produce?.name || 'Farm produce'}
        loading="lazy"
        decoding="async"
        className="absolute inset-0 h-full w-full object-cover"
        onLoad={() => setLoaded(true)}
        onError={(event) => {
          event.currentTarget.onerror = null
          setFailed(true)
          setLoaded(true)
        }}
      /> : <span className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300" role="img" aria-label={`${alt || produce?.name || 'Produce'} image unavailable`}>
        <svg viewBox="0 0 48 48" className="h-9 w-9" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <path d="M8 17.5 24 9l16 8.5v17L24 43 8 34.5v-17Z" />
          <path d="m8 17.5 16 9 16-9M24 26.5V43M18 14l16 10" />
        </svg>
        <span className="text-xs font-semibold">No image</span>
      </span>}
    </span>
  )
}