const errorHandler = (err, req, res, next) => {
  let statusCode = res.statusCode === 200 ? 500 : res.statusCode;
  let message = err.message || 'Internal Server Error';

  if (err && err.name === 'MulterError') {
    if (err.code === 'LIMIT_FILE_SIZE') {
      statusCode = 413;
      message = 'File is too large. Maximum allowed size is 150 MB.';
    } else {
      statusCode = 400;
      message = `Upload error: ${err.message}`;
    }
  } else if (err && err.statusCode && Number.isInteger(err.statusCode)) {
    statusCode = err.statusCode;
  } else if (err && err.name === 'CastError') {
    statusCode = 400;
    message = `Invalid identifier for ${err.path || 'resource'}.`;
  }

  console.error(`[Error] ${req.method} ${req.originalUrl} (${statusCode}):`, message);
  res.status(statusCode).json({
    success: false,
    message,
    code: err?.code || undefined,
    stack: process.env.NODE_ENV === 'production' ? null : err.stack,
  });
};

const notFound = (req, res, next) => {
  const error = new Error(`Not Found - ${req.originalUrl}`);
  res.status(404);
  next(error);
};

module.exports = { errorHandler, notFound };
