import { describe, expect, it } from 'vitest';
import { signInProblem } from './signInProblem';

describe('signInProblem', () => {
  it('recognises the email limit, by code, status or wording', () => {
    expect(signInProblem({ message: 'email rate limit exceeded' })).toBe('rate');
    expect(signInProblem({ message: 'x', code: 'over_email_send_rate_limit' })).toBe('rate');
    expect(signInProblem({ message: 'x', status: 429 })).toBe('rate');
    expect(signInProblem({ message: 'For security purposes, you can only request this after 42 seconds.' })).toBe('rate');
  });

  it('recognises an email no admin has registered', () => {
    expect(signInProblem({ message: 'not_registered', status: 403 })).toBe('notRegistered');
  });

  it('recognises a wrong or old code', () => {
    expect(signInProblem({ message: 'Token has expired or is invalid', code: 'otp_expired' })).toBe('badCode');
  });

  it('recognises no network', () => {
    expect(signInProblem({ message: 'Failed to fetch' })).toBe('offline');
  });

  it('passes anything else through as it came', () => {
    expect(signInProblem({ message: 'Something odd' })).toBe('Something odd');
  });
});
