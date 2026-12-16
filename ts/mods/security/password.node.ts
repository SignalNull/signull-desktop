// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Uygulama kilidi parolası: scrypt + rastgele salt, sabit zamanlı karşılaştırma.
// Düz metin parola hiçbir yerde saklanmaz veya loglanmaz.
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import type { ScryptOptions } from 'node:crypto';

export const MIN_PASSWORD_LENGTH = 6;
export const MAX_PASSWORD_LENGTH = 256;

const KEY_LENGTH = 32;
const SALT_LENGTH = 16;
const DEFAULT_PARAMS = { N: 2 ** 15, r: 8, p: 1 } as const;
// Dosya elle değiştirilirse aşırı parametrelerle süreci kilitlemesin.
const MAX_N = 2 ** 20;
const MAX_R = 16;
const MAX_P = 4;

export type PasswordHash = Readonly<{
  salt: string;
  hash: string;
  N: number;
  r: number;
  p: number;
}>;

function derive(
  password: string,
  salt: Buffer<ArrayBuffer>,
  params: Readonly<{ N: number; r: number; p: number }>
): Promise<Buffer<ArrayBuffer>> {
  const options: ScryptOptions = {
    ...params,
    maxmem: 256 * params.N * params.r + 1024 * 1024,
  };
  return new Promise((resolve, reject) => {
    scrypt(password.normalize('NFC'), salt, KEY_LENGTH, options, (err, key) =>
      err ? reject(err) : resolve(key)
    );
  });
}

export function validatePassword(value: unknown): string {
  if (typeof value !== 'string') {
    throw new Error('Parola metin olmalı');
  }
  if (value.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`Parola en az ${MIN_PASSWORD_LENGTH} karakter olmalı`);
  }
  if (value.length > MAX_PASSWORD_LENGTH) {
    throw new Error(`Parola en fazla ${MAX_PASSWORD_LENGTH} karakter olabilir`);
  }
  return value;
}

export async function hashPassword(password: string): Promise<PasswordHash> {
  const salt = randomBytes(SALT_LENGTH);
  const key = await derive(password, salt, DEFAULT_PARAMS);
  return {
    salt: salt.toString('base64'),
    hash: key.toString('base64'),
    ...DEFAULT_PARAMS,
  };
}

export function parsePasswordHash(value: unknown): PasswordHash | undefined {
  if (value == null || typeof value !== 'object') {
    return undefined;
  }
  const { salt, hash, N, r, p } = value as Record<string, unknown>;
  const isInt = (x: unknown, max: number): x is number =>
    typeof x === 'number' && Number.isInteger(x) && x >= 1 && x <= max;
  if (
    typeof salt !== 'string' ||
    typeof hash !== 'string' ||
    !isInt(N, MAX_N) ||
    !isInt(r, MAX_R) ||
    !isInt(p, MAX_P) ||
    Buffer.from(salt, 'base64').length < SALT_LENGTH ||
    Buffer.from(hash, 'base64').length !== KEY_LENGTH
  ) {
    return undefined;
  }
  return { salt, hash, N, r, p };
}

export async function verifyPassword(
  password: string,
  stored: PasswordHash
): Promise<boolean> {
  const expected = Buffer.from(stored.hash, 'base64');
  const actual = await derive(password, Buffer.from(stored.salt, 'base64'), {
    N: stored.N,
    r: stored.r,
    p: stored.p,
  });
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/** Art arda hatalı denemelerde bekleme süresi (ms). İlk 5 deneme serbest. */
export function lockoutDelayMs(failures: number): number {
  const FREE_ATTEMPTS = 5;
  if (failures < FREE_ATTEMPTS) {
    return 0;
  }
  return Math.min(30_000 * 2 ** (failures - FREE_ATTEMPTS), 15 * 60_000);
}
