// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// modsAdvancedSearch'ü gerçek şemalı bellek içi veritabanında çalıştırır.
import { assert } from 'chai';
import { cwd } from 'node:process';

import type { MessageAttributesType } from '../../../model-types.std.ts';
import type { WritableDB } from '../../../sql/Interface.std.ts';
import {
  DataReader,
  DataWriter,
  setupTests,
} from '../../../sql/Server.node.ts';
import { generateAci } from '../../../test-helpers/serviceIdUtils.std.ts';
import { IMAGE_PNG, stringToMIMEType } from '../../../types/MIME.std.ts';
import { createDB, insertData } from '../../sql/helpers.node.ts';

const ourAci = generateAci();
const friend = generateAci();

function message(
  id: string,
  sentAt: number,
  overrides: Partial<MessageAttributesType>
): MessageAttributesType {
  return {
    id,
    conversationId: 'c1',
    type: 'incoming',
    sent_at: sentAt,
    received_at: sentAt,
    timestamp: sentAt,
    sourceServiceId: friend,
    ...overrides,
  };
}

describe('mods/search/sql', () => {
  let db: WritableDB;

  beforeEach(() => {
    db = createDB();
    setupTests(db, { userDataPath: cwd() });
    insertData(db, 'conversations', [{ id: 'c1' }]);
    const messages = [
      message('m1', 1000, { body: 'fatura ödendi' }),
      message('m2', 2000, {
        body: 'işte fatura',
        type: 'outgoing',
        sourceServiceId: undefined,
      }),
      message('m3', 3000, {
        body: 'belge',
        attachments: [
          { contentType: stringToMIMEType('application/pdf'), size: 10 },
        ],
      }),
      message('m4', 4000, {
        body: 'foto',
        attachments: [{ contentType: IMAGE_PNG, size: 10 }],
      }),
      message('m5', 5000, { body: "x'); DROP TABLE messages; --" }),
    ];
    for (const m of messages) {
      DataWriter.saveMessage(db, m, { forceSave: true, ourAci });
    }
  });

  afterEach(() => {
    db.close();
  });

  const ids = (input: Parameters<typeof DataReader.modsAdvancedSearch>[1]) =>
    DataReader.modsAdvancedSearch(db, input).map(row => row.id);

  it('FTS metni ile arar, en yeniden eskiye sıralar', () => {
    assert.deepEqual(ids({ text: 'fatura', limit: 10 }), ['m2', 'm1']);
  });

  it('gönderen filtresi uygular', () => {
    assert.deepEqual(
      ids({ text: 'fatura', sender: { kind: 'me' }, limit: 10 }),
      ['m2']
    );
    assert.deepEqual(
      ids({
        text: 'fatura',
        sender: { kind: 'serviceId', serviceId: friend },
        limit: 10,
      }),
      ['m1']
    );
  });

  it('tarih aralığı uygular', () => {
    assert.deepEqual(ids({ fromMs: 2000, toMs: 4000, limit: 10 }), [
      'm3',
      'm2',
    ]);
  });

  it('dosya türüne göre arar', () => {
    assert.deepEqual(ids({ fileKind: 'pdf', limit: 10 }), ['m3']);
    assert.deepEqual(ids({ fileKind: 'image', limit: 10 }), ['m4']);
    assert.deepEqual(ids({ fileKind: 'video', limit: 10 }), []);
  });

  it('kötü niyetli girdi sadece veri olarak eşleşir', () => {
    assert.deepEqual(ids({ text: "x'); DROP TABLE messages; --", limit: 10 }), [
      'm5',
    ]);
    assert.lengthOf(ids({ limit: 10 }), 5);
  });

  it('geçersiz sorguyu reddeder', () => {
    assert.throws(() => DataReader.modsAdvancedSearch(db, { limit: 0 }));
  });
});
