import { NextResponse } from 'next/server';
import { handleApiError, resolveRequestAuth } from '../../../../lib/apiHelpers';
import { isDemoModeEnabled } from '../../../../lib/auth';

export async function GET(request: Request): Promise<NextResponse> {
  try {
    const auth = await resolveRequestAuth(request);
    return NextResponse.json({
      actor: auth.actor,
      organization: auth.actorOrganization,
      demoModeEnabled: isDemoModeEnabled(),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
