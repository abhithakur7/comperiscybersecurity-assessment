/**
 * Password hashes for users.password_hash (migration 0002, login: docs/ASSUMPTIONS.md #13).
 * Used by the API to log in and by the seed.
 *
 * scrypt from node:crypto with OWASP's parameters: N = 2^17, r = 8, p = 1, a 16-byte random
 * salt and a 32-byte key. Each hash carries its own parameters (`scrypt$N$r$p$salt$key`, salt
 * and key in base64), so the cost can be raised later and older hashes still verify.
 *
 * Memory: scrypt needs 128 * N * r bytes, which is 128 MiB per hash here, for about a quarter
 * of a second. Node refuses to run scrypt above its `maxmem` limit, 32 MiB by default, and it
 * also refuses exactly 128 MiB (OpenSSL needs slightly more), so `maxmem` is set to twice the
 * need. It is a ceiling, not an allocation. Hashes run on libuv's thread pool, 4 threads by
 * default, so at most 4 run at once (512 MiB) and the rest wait.
 */
import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto';

const N = 2 ** 17;
const R = 8;
const P = 1;
const SALT_BYTES = 16;
const KEY_BYTES = 32;

function derive(password: string, salt: Buffer, n: number, r: number, p: number, keyBytes: number): Promise<Buffer> {
  const options: ScryptOptions = { N: n, r, p, maxmem: 2 * 128 * n * r };
  // NFKC, as NIST SP 800-63B advises, so the same password typed on different systems matches.
  const input = password.normalize('NFKC');
  return new Promise((resolve, reject) => {
    scrypt(input, salt, keyBytes, options, (error, key) => (error ? reject(error) : resolve(key)));
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const key = await derive(password, salt, N, R, P, KEY_BYTES);
  return ['scrypt', N, R, P, salt.toString('base64'), key.toString('base64')].join('$');
}

/**
 * False for a wrong password and for a stored value that isn't a hash in this format, including
 * one whose key isn't 32 bytes: a key that decodes to 0 bytes would match any password, and a
 * short one would match many.
 */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, n, r, p, salt, key, ...rest] = stored.split('$');
  const params = [n, r, p].map(Number);
  if (
    scheme !== 'scrypt' ||
    rest.length > 0 ||
    !salt ||
    !key ||
    !params.every((x) => Number.isSafeInteger(x) && x > 0)
  ) {
    return false;
  }
  const expected = Buffer.from(key, 'base64');
  if (expected.length !== KEY_BYTES) return false;
  const actual = await derive(password, Buffer.from(salt, 'base64'), params[0], params[1], params[2], KEY_BYTES);
  return timingSafeEqual(actual, expected);
}
