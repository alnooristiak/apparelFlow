import type { UserRole } from './permissions';

export const SESSION_COOKIE_NAME = 'apparealflow_session';
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

export interface SessionPayload {
  userId: string;
  email: string;
  role: UserRole;
  organizationId: string | null;
  exp: number;
}

let warnedMissingSecret = false;

function getSecretString(): string {
  const configured = process.env.AUTH_SECRET?.trim();
  if (configured) {
    return configured;
  }
  if (process.env.NODE_ENV === 'production' && !warnedMissingSecret) {
    warnedMissingSecret = true;
    console.warn(
      'AUTH_SECRET is not set; using fallback session key. Set AUTH_SECRET in environment variables for production.'
    );
  }
  return 'apparealflow-dev-session-secret-configure-AUTH_SECRET';
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(encoded: string): Uint8Array {
  const padded = encoded.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((encoded.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function getHmacKey(usage: KeyUsage[]): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  return globalThis.crypto.subtle.importKey(
    'raw',
    encoder.encode(getSecretString()),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    usage
  );
}

export async function signSessionToken(
  payload: Omit<SessionPayload, 'exp'>,
  ttlSeconds = SESSION_TTL_SECONDS
): Promise<string> {
  const fullPayload: SessionPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoder = new TextEncoder();
  const payloadSegment = toBase64Url(encoder.encode(JSON.stringify(fullPayload)));
  const key = await getHmacKey(['sign']);
  const sigBuffer = await globalThis.crypto.subtle.sign(
    'HMAC',
    key,
    encoder.encode(payloadSegment)
  );
  const sigSegment = toBase64Url(new Uint8Array(sigBuffer));
  return `${payloadSegment}.${sigSegment}`;
}

export async function verifySessionToken(token: string | undefined | null): Promise<SessionPayload | null> {
  if (!token || typeof token !== 'string') {
    return null;
  }
  const parts = token.split('.');
  if (parts.length !== 2) {
    return null;
  }
  const [payloadSegment, sigSegment] = parts;
  if (!payloadSegment || !sigSegment) {
    return null;
  }

  try {
    const encoder = new TextEncoder();
    const key = await getHmacKey(['verify']);
    const sigBytes = fromBase64Url(sigSegment);
    const sigArrayBuffer = new ArrayBuffer(sigBytes.byteLength);
    new Uint8Array(sigArrayBuffer).set(sigBytes);
    const valid = await globalThis.crypto.subtle.verify(
      'HMAC',
      key,
      sigArrayBuffer,
      encoder.encode(payloadSegment)
    );
    if (!valid) {
      return null;
    }

    const decoded = new TextDecoder().decode(fromBase64Url(payloadSegment));
    const parsed = JSON.parse(decoded) as Partial<SessionPayload>;
    if (
      !parsed ||
      typeof parsed.userId !== 'string' ||
      typeof parsed.email !== 'string' ||
      typeof parsed.role !== 'string' ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }
    if (parsed.exp <= Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed as SessionPayload;
  } catch {
    return null;
  }
}

export function extractCookieFromHeader(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) {
    return null;
  }
  const prefix = `${name}=`;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      return decodeURIComponent(trimmed.slice(prefix.length));
    }
  }
  return null;
}
