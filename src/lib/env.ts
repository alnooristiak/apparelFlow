/**
 * Runtime environment validation without ever logging secret values.
 */

export interface ValidatedEnvSummary {
  hasDatabaseUrl: boolean;
  hasDirectUrl: boolean;
  appUrl: string;
}

let cachedValidated = false;

function isValidUrl(value: string, allowedProtocols: string[]): boolean {
  try {
    const parsed = new URL(value);
    return allowedProtocols.includes(parsed.protocol);
  } catch {
    return false;
  }
}

export function validateRuntimeEnv(): ValidatedEnvSummary {
  const databaseUrl = process.env.DATABASE_URL?.trim() ?? '';
  const directUrl = process.env.DIRECT_URL?.trim() ?? '';
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim() || 'http://localhost:3000';

  const issues: string[] = [];

  if (!databaseUrl || !isValidUrl(databaseUrl, ['postgres:', 'postgresql:'])) {
    issues.push('DATABASE_URL must be a valid postgres:// or postgresql:// URI');
  }

  if (directUrl && !isValidUrl(directUrl, ['postgres:', 'postgresql:'])) {
    issues.push('DIRECT_URL must be a valid postgres:// or postgresql:// URI when set');
  } else if (!directUrl) {
    issues.push('DIRECT_URL is not configured');
  }

  if (!isValidUrl(appUrl, ['http:', 'https:'])) {
    issues.push('NEXT_PUBLIC_APP_URL must be a valid http:// or https:// URL');
  }

  if (issues.length > 0 && !cachedValidated) {
    cachedValidated = true;
    if (process.env.NODE_ENV === 'production') {
      console.error(
        JSON.stringify({
          level: 'error',
          event: 'env_validation_warning',
          issues,
        })
      );
    }
  } else {
    cachedValidated = true;
  }

  return {
    hasDatabaseUrl: Boolean(databaseUrl),
    hasDirectUrl: Boolean(directUrl),
    appUrl,
  };
}
