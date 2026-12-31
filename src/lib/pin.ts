// Staff PINs are checked on the device so they work offline. This stops staff
// entering work under each other's names. It is not strong security: a 4-digit
// PIN can be brute-forced by anyone with access to the device storage.

export function newSalt(): string {
  return crypto.randomUUID();
}

export async function hashPin(pin: string, salt: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${pin}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function isValidPin(pin: string): boolean {
  return /^\d{4}$/.test(pin);
}
