import crypto from 'crypto';

// Runtime encryption key derived from APP_SECRET env or generated securely in memory
const SECRET_MATERIAL = process.env.APP_SECRET || crypto.randomBytes(32).toString('hex');
const AES_KEY = crypto.createHash('sha256').update(SECRET_MATERIAL).digest();

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  if (!stored || !password) return false;
  if (stored.startsWith('scrypt:')) {
    const parts = stored.split(':');
    if (parts.length !== 3) return false;
    const salt = parts[1];
    const hashHex = parts[2];
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(hashHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  }
  return false;
}

export function validatePasswordPolicy(password: string, userId?: string): string | null {
  if (!password || password.length < 8) {
    return '비밀번호는 8자 이상이어야 합니다.';
  }
  if (Buffer.byteLength(password, 'utf8') > 72) {
    return '비밀번호는 72바이트 이하여야 합니다.';
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return '비밀번호는 영문자와 숫자를 모두 포함해야 합니다.';
  }
  if (userId && password.toLowerCase().includes(userId.toLowerCase())) {
    return '비밀번호에 아이디를 포함할 수 없습니다.';
  }
  return null;
}

export function encryptValue(plain: string): string {
  if (!plain) return '';
  if (plain.startsWith('{enc}')) return plain;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', AES_KEY, iv);
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `{enc}${Buffer.concat([iv, tag, encrypted]).toString('base64')}`;
}

export function decryptValue(stored: string): string {
  if (!stored) return '';
  if (!stored.startsWith('{enc}')) return stored;
  try {
    const raw = Buffer.from(stored.slice(5), 'base64');
    const iv = raw.subarray(0, 12);
    const tag = raw.subarray(12, 28);
    const data = raw.subarray(28);
    const decipher = crypto.createDecipheriv('aes-256-gcm', AES_KEY, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  } catch {
    return '';
  }
}

export function randomToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('hex');
}

export function generateTempPassword(length = 12): string {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const all = letters + digits;
  let result = letters[crypto.randomInt(letters.length)] + digits[crypto.randomInt(digits.length)];
  for (let i = 2; i < length; i++) {
    result += all[crypto.randomInt(all.length)];
  }
  return result.split('').sort(() => crypto.randomInt(3) - 1).join('');
}

// Base32 encode/decode for RFC 6238 TOTP
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function generateTotpSecret(): string {
  const bytes = crypto.randomBytes(20);
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    out += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return out;
}

function base32Decode(secret: string): Buffer {
  const clean = secret.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

function hotp(key: Buffer, counter: number): string {
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac('sha1', key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(code % 1_000_000).padStart(6, '0');
}

export function verifyTotp(secret: string, token: string, lastStep = 0): { valid: boolean; step: number } {
  if (!/^\d{6}$/.test(token)) return { valid: false, step: 0 };
  const key = base32Decode(secret);
  const currentStep = Math.floor(Date.now() / 30000);
  for (const delta of [-1, 0, 1]) {
    const step = currentStep + delta;
    if (step <= lastStep) continue;
    const expected = hotp(key, step);
    if (crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(token))) {
      return { valid: true, step };
    }
  }
  return { valid: false, step: 0 };
}

export function isSafeHttpUrl(url: string): boolean {
  if (!url) return false;
  if (url.startsWith('/') && !url.startsWith('//')) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isSafeMailHost(host: string): boolean {
  const h = (host || '').trim().toLowerCase();
  if (!h || h.length > 100) return false;
  if (h === 'localhost' || h === '127.0.0.1' || h === '::1' || h === '0.0.0.0') return false;
  if (h.startsWith('169.254.')) return false;
  return /^[a-z0-9.-]+$/.test(h);
}
