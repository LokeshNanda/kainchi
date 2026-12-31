/** Why a sign-in step failed, as a key the sign-in screen has words for. */
export type SignInProblem = 'rate' | 'notRegistered' | 'badCode' | 'offline';

interface AuthFailure {
  message: string;
  code?: string;
  status?: number;
}

/**
 * Sorts a failure from the sign-in server into the few cases an owner can act
 * on. Anything else comes back as the server's own message.
 */
export function signInProblem(error: AuthFailure): SignInProblem | string {
  const text = `${error.code ?? ''} ${error.message}`.toLowerCase();
  // Raised by hook_allow_signup in supabase/schema.sql.
  if (text.includes('not_registered')) return 'notRegistered';
  if (error.status === 429 || text.includes('rate_limit') || text.includes('rate limit') || text.includes('security purposes')) {
    return 'rate';
  }
  if (text.includes('otp_expired') || text.includes('expired') || text.includes('invalid')) return 'badCode';
  if (text.includes('failed to fetch') || text.includes('network') || text.includes('load failed')) return 'offline';
  return error.message;
}
