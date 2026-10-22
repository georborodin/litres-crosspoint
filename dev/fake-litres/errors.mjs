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

// Request parameters production refuses before the endpoint runs, each in
// `error_descriptions` as {loc, msg, type}, in pydantic's words.
export function paramsInvalid(descriptions) {
  return new ApiError(422, 'ParamValidationError', {
    title: 'Validation error because of request parameters',
    detail: 'Received a validation error while interpreting request parameters. See error_descriptions for details',
    error_descriptions: descriptions,
  });
}

// A required form field is missing. Production reads form fields only from a
// form-encoded body, so a body sent without that content type lands here too.
export function fieldRequired(field) {
  return paramsInvalid([{ loc: ['body', field], msg: 'Field required', type: 'missing' }]);
}

// Parameters that are each valid but don't go together: a detail and no
// error_descriptions.
function paramsConflict(detail) {
  return new ApiError(422, 'ParamValidationError', { title: 'Validation error because of request parameters', detail });
}

// An `after` or `before` cursor the endpoint can't read, or both at once.
export function malformedCursor() {
  return paramsConflict('The page cursor is not valid');
}

// Page-number paging's rules for combining its parameters, in the order
// production checks them, with production's details.
export function pageWithCursor() {
  return paramsConflict(
    'Unable to determine pagination type. Use either page pagination params or cursor pagination params, not both');
}

export function pageWithoutPageSize() {
  return paramsConflict('page and page_size must be passed together');
}

export function limitBelowPageSize() {
  return paramsConflict('limit must be greater than or equal to page_size');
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

// File links. An unknown file id gets 404 whether or not a session is sent.
// Production names the kind of resource and its id too.
export function fileNotFound(fileId) {
  return new ApiError(404, 'ResourceNotFoundByID', {
    title: 'No such resource',
    detail: 'The fake has no file with the id ' + fileId,
    code: 'FILE_NOT_FOUND',
    resource_type: 'file',
    resource_id: Number(fileId),
  });
}

// A book the catalog doesn't have, on its details and on its files, with or
// without a session.
export function artNotFound(artId) {
  return new ApiError(404, 'ResourceNotFoundByID', {
    title: 'Resource not found',
    detail: 'The fake has no art with the id ' + artId,
    resource_type: 'art',
    resource_id: /^\d+$/.test(artId) ? Number(artId) : artId,
  });
}

// The refusals of a known file's link share one type and title, and differ in
// their code.
const refuseLink = (detail, code) => new ApiError(401, 'Unauthorized', { title: 'No link to this file', detail, code });

export function anonymousAccessDenied() {
  return refuseLink('Only a signed-in user can get a link to this file', 'ANONYMOUS_ACCESS_DENIED');
}

export function userArtNotFound() {
  return refuseLink('The user does not own the book this file belongs to', 'USER_ART_NOT_FOUND');
}

export function downloadLimitExceeded() {
  return refuseLink('The user has used up this book\'s downloads', 'DOWNLOAD_LIMIT_EXCEEDED');
}
