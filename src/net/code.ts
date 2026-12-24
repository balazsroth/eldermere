/** Room codes, addresses at the broker, and which builds understand each other. */

/** Raised only when the greeting itself changes; ordinary differences are caught by `BUILD`. */
export const PROTOCOL = 1;
export const CODE_LENGTH = 6;
/** No 0/O, 1/I/L, 2/Z, 5/S, 8/B, U/V, and no vowels, so that no code reads as a word. */
export const ALPHABET = 'CDFGHJKMNPQRTWXY34679';

/** Every build has its own hash in the name of its script. Two players must run the same rules, so it must be equal. */
export const buildOf = (url: string): string => /-([\w-]{8})\.m?js(?:[?#]|$)/.exec(url)?.[1] ?? 'dev';
export const BUILD = buildOf(import.meta.url);

/** `n` equally likely characters (values that would favour the first letters are thrown away). */
export function randomText(n: number, alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789'): string {
  const limit = 256 - (256 % alphabet.length), buf = new Uint8Array(n * 2); let out = '';
  while (out.length < n) { crypto.getRandomValues(buf); for (const b of buf) if (b < limit && out.length < n) out += alphabet[b % alphabet.length]; }
  return out;
}
export const newCode = (): string => randomText(CODE_LENGTH, ALPHABET);
/** What a player typed, cleaned; null when it cannot be a room of ours. */
export function readCode(text: string): string | null {
  const c = text.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return c.length === CODE_LENGTH && [...c].every((x) => ALPHABET.includes(x)) ? c : null;
}
export const address = (code: string): string => `eldermere-v${PROTOCOL}-${code}`;
