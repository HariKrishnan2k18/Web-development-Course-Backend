import { randomBytes, scrypt as derive, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(derive);
const options = { N: 131072, r: 8, p: 1, maxmem: 160 * 1024 * 1024 };
const parseHash = (value) => {
  if (typeof value !== "string") return null;
  if (/^scrypt\$[a-f0-9]{32}\$[a-f0-9]{128}$/.test(value)) {
    const [, salt, hash] = value.split("$");
    return { salt, hash, options };
  }
  const match = /^scrypt\$(\d+)\$(\d+)\$(\d+)\$([a-f0-9]{32})\$([a-f0-9]{128})$/.exec(value);
  if (!match) return null;
  const [, n, r, p, salt, hash] = match;
  // Bound work and memory even if a stored hash is malformed.
  const N = Number(n);
  if (![16384, 32768, 65536, 131072].includes(N) || Number(r) !== 8 || ![1, 2, 3].includes(Number(p))) return null;
  return { salt, hash, options: { ...options, N, p: Number(p) } };
};
export const isPasswordHash = (value) => parseHash(value) !== null;
export async function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const key = await scrypt(password, salt, 64, options);
  return `scrypt$${salt}$${key.toString("hex")}`;
}
export async function verifyPassword(password, stored) {
  const parsed = parseHash(stored);
  if (typeof password !== "string" || password.length > 1024 || !parsed) return false;
  return timingSafeEqual(await scrypt(password, parsed.salt, 64, parsed.options), Buffer.from(parsed.hash, "hex"));
}
