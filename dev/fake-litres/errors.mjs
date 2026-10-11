// Errors a handler throws. The router renders every one of them through the
// same error envelope, so endpoints can't disagree about its shape.
export class ApiError extends Error {
  // `fields` holds the optional `title`, `detail`, `code` and any other key
  // production includes for this error type; pass only the ones it does.
  // `headers` go on the response, like Retry-After.
  constructor(status, type, fields = {}, headers = {}) {
    super(fields.title || fields.detail || type);
    this.status = status;
    this.type = type;
    this.fields = fields;
    this.headers = headers;
  }
}

// Production answers a missing, unknown and revoked session identically.
export function permissionMissing() {
  return new ApiError(403, 'PermissionMissing', { title: 'Permission required for this endpoint is missing' });
}

// A required form field is missing. Production reads form fields only from a
// form-encoded body, so a body sent without that content type lands here too.
export function fieldRequired(field) {
  return new ApiError(422, 'ParamValidationError', {
    title: 'Validation error because of request parameters',
    detail: 'Received a validation error while interpreting request parameters. See error_descriptions for details',
    error_descriptions: [{ loc: ['body', field], msg: 'Field required', type: 'missing' }],
  });
}

// An `after` or `before` cursor the endpoint can't read, or both at once.
export function malformedCursor() {
  return new ApiError(422, 'ParamValidationError', {
    title: 'Validation error because of request parameters',
    detail: 'The page cursor is not valid',
  });
}

// OAuth errors carry a `detail` and no `title`.
export function invalidClientId(clientId) {
  return new ApiError(401, 'InvalidClientIdError', { detail: 'Invalid client id: ' + clientId });
}

export function unauthorizedClient(grantType) {
  return new ApiError(400, 'UnauthorizedClientAPIError', { detail: 'The client may not use the grant type ' + grantType });
}

export function unsupportedGrantType(grantType) {
  return new ApiError(400, 'UnsupportedGrantError', { title: 'Unsupported grant type', detail: 'The fake serves only the device-code grant, not ' + grantType });
}

// The device-code token endpoint's answers until it issues a token.
export function authorizationPending() {
  return new ApiError(403, 'AuthorizationPendingError', { detail: 'Waiting for the user to approve the code' });
}

export function accessDenied() {
  return new ApiError(403, 'AccessDeniedError', { detail: 'The user denied the request' });
}

export function expiredToken() {
  return new ApiError(403, 'ExpiredTokenError', { detail: 'The device code has expired' });
}

// An unknown device code, or one issued to another client.
export function invalidAuthCode() {
  return new ApiError(400, 'InvalidAuthCodeError', { detail: 'Invalid device code' });
}

// Production sends an empty detail, and Retry-After in whole seconds.
export function tooManyRequests(retryAfter) {
  return new ApiError(429, 'TooManyRequests', { title: 'Too many requests', detail: '' }, { 'retry-after': String(retryAfter) });
}
