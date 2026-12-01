function notFound(req, res) {
  res.status(404).json({ message: `Route not found: ${req.method} ${req.originalUrl}` })
}

function errorHandler(error, req, res, next) {
  if (error.code === 'LIMIT_FILE_SIZE') console.warn('Image upload rejected because the file exceeded the size limit')
  else if (error.message?.startsWith('Choose a JPEG, PNG or WebP')) console.warn('Image upload rejected because the file type is unsupported')
  else if (error.code === 'LIMIT_FILE_COUNT') console.warn('Image upload rejected because multiple files were submitted')
  else console.error(error)
  const status = error.statusCode || (error.code === 'LIMIT_FILE_SIZE' ? 413 : ['LIMIT_FILE_COUNT'].includes(error.code) || error.message?.startsWith('Choose a JPEG, PNG or WebP') ? 400 : 500)
  res.status(status).json({
    message: status === 500 ? 'Internal server error' : error.code === 'LIMIT_FILE_SIZE' ? 'Profile photo must be 2 MB or smaller' : error.code === 'LIMIT_FILE_COUNT' ? 'Upload one image at a time' : error.message,
  })
}

module.exports = { notFound, errorHandler }
