function notFound(req, res) {
  res.status(404).json({ success: false, message: `Route not found: ${req.method} ${req.originalUrl}` })
}

function errorHandler(error, req, res, next) {
  void next
  if (error.code === 'LIMIT_FILE_SIZE') console.warn('Image upload rejected because the file exceeded the size limit')
  else if (error.message?.startsWith('Choose a JPEG, PNG or WebP')) console.warn('Image upload rejected because the file type is unsupported')
  else if (error.code === 'LIMIT_FILE_COUNT') console.warn('Image upload rejected because multiple files were submitted')
  else console.error(error)
  const isImageTypeError = /image must be a JPEG, PNG or WebP/i.test(error.message || '')
  const status = error.statusCode || (error.code === 'LIMIT_FILE_SIZE' ? 413 : ['LIMIT_FILE_COUNT'].includes(error.code) || isImageTypeError ? 400 : 500)
  const message = error.code === 'LIMIT_FILE_SIZE'
    ? req.originalUrl.includes('/produce') ? 'Produce image must be 3 MB or smaller' : 'Profile photo must be 2 MB or smaller'
    : error.code === 'LIMIT_FILE_COUNT' ? 'Upload one image at a time' : error.message
  res.status(status).json({
    success: false,
    message: status === 500 ? 'Internal server error' : message,
  })
}

module.exports = { notFound, errorHandler }
