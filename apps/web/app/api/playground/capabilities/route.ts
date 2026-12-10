/**
 * GET /api/playground/capabilities
 *
 * Tells the playground UI what this host can do, so it can say so up front instead of failing on
 * the first Run. See lib/playground-policy.ts.
 *
 * @copyright 2024-2026 nirholas
 * @license MIT
 */

import { NextResponse } from 'next/server';
import { getPlaygroundCapabilities, LOCAL_EXECUTION_DISABLED_MESSAGE } from '@/lib/playground-policy';

export const dynamic = 'force-dynamic';

export async function GET(): Promise<NextResponse> {
  const capabilities = getPlaygroundCapabilities();
  return NextResponse.json({
    ...capabilities,
    message: capabilities.localExecution ? null : LOCAL_EXECUTION_DISABLED_MESSAGE,
  });
}
