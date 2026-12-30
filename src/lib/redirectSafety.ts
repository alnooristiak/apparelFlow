const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f]/;

/**
 * Validates that `rawNext` is strictly a same-origin relative path starting with `/`
 * (rejecting protocol-relative `//`, backslashes, control characters, and external schemes).
 * Returns `fallback` whenever the candidate is empty or unsafe.
 */
export function sanitizeNextRedirectPath(
  rawNext: string | null | undefined,
  fallback = '/dashboard'
): string {
  if (!rawNext || typeof rawNext !== 'string') {
    return fallback;
  }

  const trimmed = rawNext.trim();
  if (!trimmed || CONTROL_CHARS_RE.test(trimmed)) {
    return fallback;
  }

  // Reject raw backslashes or protocol-relative / non-root prefixes immediately
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\')) {
    return fallback;
  }

  // Also check decoded form in case callers pass double-encoded // or /\ or scheme smuggling
  let decoded = trimmed;
  try {
    decoded = decodeURIComponent(trimmed);
  } catch {
    return fallback;
  }

  if (
    !decoded.startsWith('/') ||
    decoded.startsWith('//') ||
    decoded.includes('\\') ||
    CONTROL_CHARS_RE.test(decoded)
  ) {
    return fallback;
  }

  try {
    const parsed = new URL(trimmed, 'https://apparealflow.local');
    if (parsed.origin !== 'https://apparealflow.local') {
      return fallback;
    }
    if (!parsed.pathname.startsWith('/') || parsed.pathname.startsWith('//')) {
      return fallback;
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return fallback;
  }
}

/**
 * Resolves post-login destination from an optional `next` query param.
 * - Any unsafe/non-relative `next` param always falls back to `/dashboard`.
 * - When `next` is omitted, PLATFORM_SUPER_ADMIN lands on `/super-admin` and others on `/dashboard`.
 */
export function resolvePostLoginRedirect(
  rawNext: string | null | undefined,
  userRole?: string | null
): string {
  if (rawNext && rawNext.trim().length > 0) {
    return sanitizeNextRedirectPath(rawNext, '/dashboard');
  }
  return userRole === 'PLATFORM_SUPER_ADMIN' ? '/super-admin' : '/dashboard';
}
