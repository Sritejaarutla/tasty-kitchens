import mongoose from 'mongoose';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** Validates part of a request and returns the parsed value. */
export function parse(schema, value) {
  const result = schema.safeParse(value ?? {});
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  const field = issue.path.join('.');
  // Messages written for people stand alone. Zod's own ones need the field name.
  const generic = /^(Invalid|Too |Unrecognized)/.test(issue.message);
  throw new HttpError(400, generic && field ? `${field}: ${issue.message}` : issue.message);
}

export const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function objectId(value) {
  if (!mongoose.isObjectIdOrHexString(value)) throw new HttpError(404, 'Not found');
  return value;
}

export function errorHandler(err, req, res, _next) {
  if (res.headersSent) return res.end();
  let status = err.status || err.statusCode || 500;
  let message = err.message;
  if (err.code === 11000) [status, message] = [409, 'That already exists'];
  if (status >= 500) {
    console.error(err);
    message = 'Something went wrong on our side. Please try again.';
  }
  res.status(status).json({ error: message });
}
