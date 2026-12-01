function notFound(req, res) {
  res.status(404).json({ message: `Route not found: ${req.method} ${req.originalUrl}` })
}

function errorHandler(error, req, res, next) {
  console.error(error)
  const status = error.statusCode || (error.code === 'LIMIT_FILE_SIZE' ? 413 : error.message?.startsWith('Profile photo must be') ? 400 : 500)
  res.status(status).json({
    message: status === 500 ? 'Internal server error' : error.code === 'LIMIT_FILE_SIZE' ? 'Profile photo must be 5 MB or smaller' : error.message,
  })
}

module.exports = { notFound, errorHandler }
