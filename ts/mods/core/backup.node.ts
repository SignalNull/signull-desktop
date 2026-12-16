// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- bağımsız mod
import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  scrypt,
} from 'node:crypto';
import { z } from 'zod';
const header = Buffer.from('SigNull1');
const password = z.string().min(12).max(256);
function derive(
  value: unknown,
  salt: Buffer<ArrayBuffer>
): Promise<Buffer<ArrayBuffer>> {
  const input = password.parse(value);
  return new Promise((resolve, reject) =>
    scrypt(
      input,
      salt,
      32,
      { N: 65536, r: 8, p: 1, maxmem: 96 * 1024 * 1024 },
      (error, key) => {
        if (error) reject(error);
        else resolve(Buffer.from(key));
      }
    )
  );
}
export async function sealSettings(
  text: string,
  value: unknown
): Promise<Buffer<ArrayBuffer>> {
  const salt = randomBytes(16);
  const nonce = randomBytes(12);
  const key = await derive(value, salt);
  try {
    const cipher = createCipheriv('aes-256-gcm', key, nonce);
    cipher.setAAD(header);
    return Buffer.concat([
      header,
      salt,
      nonce,
      cipher.update(text, 'utf8'),
      cipher.final(),
      cipher.getAuthTag(),
    ]);
  } finally {
    key.fill(0);
  }
}
export async function openSettings(
  file: Buffer<ArrayBuffer>,
  value: unknown
): Promise<string> {
  if (file.length < 52 || !file.subarray(0, 8).equals(header))
    throw new Error('Geçersiz yedek');
  const key = await derive(value, file.subarray(8, 24));
  try {
    const cipher = createDecipheriv('aes-256-gcm', key, file.subarray(24, 36));
    cipher.setAAD(header);
    cipher.setAuthTag(file.subarray(-16));
    return Buffer.concat([
      cipher.update(file.subarray(36, -16)),
      cipher.final(),
    ]).toString('utf8');
  } finally {
    key.fill(0);
  }
}
