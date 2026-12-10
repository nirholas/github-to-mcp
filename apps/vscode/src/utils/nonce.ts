/**
 * CSP nonce for webview scripts. Drawn from the operating system CSPRNG so a
 * page cannot predict the nonce of a later webview and inject a script that
 * the Content-Security-Policy would accept.
 */

import { randomBytes } from 'crypto';

/** Returns 128 bits of randomness as 32 hex characters. */
export function getNonce(): string {
  return randomBytes(16).toString('hex');
}
