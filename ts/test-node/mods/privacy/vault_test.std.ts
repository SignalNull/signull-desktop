// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

import { assert } from 'chai';

import {
  EMPTY_VAULT,
  MAX_DELETED,
  MAX_EVENTS_PER_CONTACT,
  activityInputSchema,
  addActivity,
  addDeleted,
  deletedInputSchema,
  describeActivity,
  purgeExpired,
} from '../../../mods/privacy/vault.std.ts';
import type { DeletedCopy } from '../../../mods/privacy/vault.std.ts';

const MIN = 60 * 1000;

const copy = (deletedAt: number, expiresAt?: number): DeletedCopy => ({
  conversationId: 'c1',
  body: 'gizli',
  attachments: [],
  sentAt: 1,
  deletedAt,
  ...(expiresAt == null ? {} : { expiresAt }),
});

describe('mods/privacy/vault', () => {
  it('kişi başına son N olayı yeniden eskiye tutar', () => {
    let vault = EMPTY_VAULT;
    for (let i = 0; i < MAX_EVENTS_PER_CONTACT + 5; i += 1) {
      vault = addActivity(vault, 'c1', {
        kind: i % 2 ? 'message' : 'Read',
        at: i * 2 * MIN,
      });
    }
    const events = vault.activity.c1 ?? [];
    assert.lengthOf(events, MAX_EVENTS_PER_CONTACT);
    assert.strictEqual(events[0]?.at, (MAX_EVENTS_PER_CONTACT + 4) * 2 * MIN);
  });

  it('art arda gelen yazıyor olaylarını birleştirir, aynı olayı tekrar eklemez', () => {
    let vault = addActivity(EMPTY_VAULT, 'c1', { kind: 'typing', at: 0 });
    vault = addActivity(vault, 'c1', { kind: 'typing', at: 10_000 });
    assert.deepEqual(vault.activity.c1, [{ kind: 'typing', at: 10_000 }]);

    const before = addActivity(vault, 'c1', { kind: 'Read', at: 5 * MIN });
    assert.strictEqual(
      addActivity(before, 'c1', { kind: 'typing', at: 10_000 }),
      before
    );
  });

  it('silinen kopya sayısını sınırlar ve süresi dolanı temizler', () => {
    let vault = EMPTY_VAULT;
    for (let i = 0; i <= MAX_DELETED; i += 1) {
      vault = addDeleted(vault, `m${i}`, copy(i));
    }
    assert.lengthOf(Object.keys(vault.deleted), MAX_DELETED);
    assert.isUndefined(vault.deleted.m0);

    vault = addDeleted(EMPTY_VAULT, 'kalici', copy(1));
    vault = addDeleted(vault, 'gecici', copy(1, 100));
    assert.deepEqual(Object.keys(purgeExpired(vault, 101).deleted), ['kalici']);
  });

  it('IPC girdisini doğrular', () => {
    assert.isFalse(activityInputSchema.safeParse(['c1', 'online', 1]).success);
    assert.isFalse(activityInputSchema.safeParse(['', 'Read', 1]).success);
    assert.isTrue(activityInputSchema.safeParse(['c1', 'Read', 1]).success);
    assert.isFalse(
      deletedInputSchema.safeParse([
        'm1',
        { ...copy(1), body: 'x'.repeat(20_000) },
      ]).success
    );
  });

  it('dürüst ve okunur metin üretir', () => {
    assert.strictEqual(
      describeActivity({ kind: 'typing', at: 0 }, 5 * MIN),
      '5 dk önce, yazıyordu'
    );
    assert.strictEqual(
      describeActivity({ kind: 'Read', at: 0 }, 3 * 60 * MIN),
      '3 sa önce, mesajını okudu'
    );
  });
});
