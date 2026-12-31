/**
 * Typed errors for network APIs, with user-facing messages.
 *
 * Messages never include API keys or request URLs, because URLs can carry
 * a key as a query parameter.
 */

/** An API failure with a kind that the UI maps to a message. */
export class ApiError extends Error {
  /**
   * Create an API error.
   *
   * @param kind - One of: missing-key, invalid-key, rate-limit, offline,
   *     network, timeout, not-found, bad-response, server.
   * @param message - A user-facing message.
   * @param options - `{ service, status }` for context.
   */
  constructor(kind, message, { service = null, status = null } = {}) {
    super(message);
    this.name = 'ApiError';
    this.kind = kind;
    this.service = service;
    this.status = status;
  }
}

const DEFAULT_TIMEOUT_MS = 20_000;

/**
 * Fetch JSON, turning network and HTTP failures into ApiError.
 *
 * @param url - The request URL. Never logged.
 * @param options - `{ service, init, timeoutMs, statusMessages, classify }`.
 *     statusMessages maps an HTTP status to `{ kind, message }`. classify
 *     is called as `classify(status, body)` for error responses and may
 *     return an ApiError to use instead of the default mapping.
 * @returns The parsed JSON body.
 * @throws ApiError on any failure.
 */
export async function fetchJson(url, options = {}) {
  const {
    service = 'The service',
    init = {},
    timeoutMs = DEFAULT_TIMEOUT_MS,
    statusMessages = {},
    classify = null,
  } = options;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw offlineError(service);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res;
  try {
    res = await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new ApiError(
        'timeout',
        `${service} took too long to respond. Try again.`,
        { service },
      );
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw offlineError(service);
    }
    throw new ApiError(
      'network',
      `Couldn't reach ${service}. Check your connection and try again.`,
      { service },
    );
  } finally {
    clearTimeout(timer);
  }

  let body = null;
  const text = await res.text();
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = null;
  }
  if (!res.ok) {
    throw (
      classify?.(res.status, body) ??
      httpError(res.status, service, statusMessages)
    );
  }
  if (body === null) {
    throw new ApiError(
      'bad-response',
      `${service} sent a response the app couldn't read.`,
      { service, status: res.status },
    );
  }
  return body;
}

function offlineError(service) {
  return new ApiError(
    'offline',
    `You're offline, so ${service} can't be reached. ` +
      'You can still enter food manually.',
    { service },
  );
}

function httpError(status, service, statusMessages) {
  const custom = statusMessages[status];
  if (custom) {
    return new ApiError(custom.kind, custom.message, { service, status });
  }
  if (status === 429) {
    return new ApiError(
      'rate-limit',
      `${service} rate limit reached. Wait a minute and try again.`,
      { service, status },
    );
  }
  if (status === 401 || status === 403) {
    return new ApiError(
      'invalid-key',
      `${service} rejected the API key. Check it in Settings.`,
      { service, status },
    );
  }
  if (status === 404) {
    return new ApiError('not-found', `${service} found nothing.`, {
      service,
      status,
    });
  }
  return new ApiError(
    status >= 500 ? 'server' : 'bad-response',
    `${service} returned an error (${status}). Try again later.`,
    { service, status },
  );
}
