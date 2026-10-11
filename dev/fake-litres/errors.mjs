// Errors a handler throws. The router renders every one of them through the
// same error envelope, so endpoints can't disagree about its shape.
export class ApiError extends Error {
  // `fields` holds the optional `title`, `detail` and `code`; pass only the
  // ones production includes for this error type.
  constructor(status, type, fields = {}) {
    super(fields.title || type);
    this.status = status;
    this.type = type;
    this.fields = fields;
  }
}

// Production answers a missing, unknown and revoked session identically.
export function permissionMissing() {
  return new ApiError(403, 'PermissionMissing', { title: 'Permission required for this endpoint is missing' });
}
