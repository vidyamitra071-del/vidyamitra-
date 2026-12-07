const fs = require('node:fs')
const path = require('node:path')

if (process.env.APP_ENV === 'staging') {
  const localEnvPath = path.resolve(process.cwd(), '.env.local')

  function isLocalEnvPath(filePath) {
    return typeof filePath === 'string' && path.resolve(filePath) === localEnvPath
  }

  for (const method of ['statSync', 'readFileSync']) {
    const original = fs[method]
    fs[method] = function (filePath, ...args) {
      if (isLocalEnvPath(filePath)) {
        const error = new Error('Staging does not load .env.local.')
        error.code = 'ENOENT'
        error.path = filePath
        throw error
      }
      return original.call(this, filePath, ...args)
    }
  }
}
