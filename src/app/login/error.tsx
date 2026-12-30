'use client';

import React from 'react';
import { AuthErrorBoundary } from '../../components/AuthErrorBoundary';

export default function LoginErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return <AuthErrorBoundary error={error} reset={reset} title="Sign-in page error" />;
}
