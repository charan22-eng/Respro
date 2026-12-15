export class HttpError extends Error {
  constructor(status, code, message, { retryAfter } = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

export function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

export function log(level, event, fields = {}) {
  const write = level === 'error' ? console.error : console.log;
  write(JSON.stringify({ time: new Date().toISOString(), level, event, ...fields }));
}
