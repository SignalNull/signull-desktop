// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Grup istatistiği ve kişi filtresi sorgularını gerçek şemalı bellek içi
// veritabanında çalıştırır.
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
import { createDB, insertData } from '../../sql/helpers.node.ts';

const ourAci = generateAci();
const ali = generateAci();
const veli = generateAci();

function message(
  id: string,
  sentAt: number,
  overrides: Partial<MessageAttributesType> = {}
): MessageAttributesType {
  return {
    id,
    conversationId: 'g1',
    type: 'incoming',
    sent_at: sentAt,
    received_at: sentAt,
    timestamp: sentAt,
    sourceServiceId: ali,
    body: id,
    ...overrides,
  };
}

describe('mods/groups/sql', () => {
  let db: WritableDB;

  beforeEach(() => {
    db = createDB();
    setupTests(db, { userDataPath: cwd() });
    insertData(db, 'conversations', [{ id: 'g1' }, { id: 'g2' }]);
    const messages = [
      message('a1', 1000),
      message('a2', 2000),
      message('a3', 3000),
      message('v1', 2500, { sourceServiceId: veli }),
      message('me1', 2600, { type: 'outgoing', sourceServiceId: undefined }),
      message('old', 10, { sourceServiceId: veli }),
      message('other', 2000, { conversationId: 'g2' }),
    ];
    for (const m of messages) {
      DataWriter.saveMessage(db, m, { forceSave: true, ourAci });
    }
  });

  afterEach(() => {
    db.close();
  });

  it('son N gündeki mesaj sayısını gönderene göre sayar', () => {
    const rows = DataReader.modsGroupActivity(db, {
      conversationId: 'g1',
      sinceMs: 500,
      limit: 10,
    });
    assert.sameDeepMembers(rows, [
      { author: ali, count: 3 },
      { author: veli, count: 1 },
      { author: 'me', count: 1 },
    ]);
    assert.deepEqual(rows[0], { author: ali, count: 3 });
  });

  it('sadece seçilen kişinin mesajlarını döndürür', () => {
    const ids = (
      author: { kind: 'me' } | { kind: 'serviceId'; serviceId: string }
    ) =>
      DataReader.modsGroupMemberMessages(db, {
        conversationId: 'g1',
        author,
        limit: 50,
      }).map(row => row.id);
    assert.deepEqual(ids({ kind: 'serviceId', serviceId: ali }), [
      'a3',
      'a2',
      'a1',
    ]);
    assert.deepEqual(ids({ kind: 'serviceId', serviceId: veli }), [
      'v1',
      'old',
    ]);
    assert.deepEqual(ids({ kind: 'me' }), ['me1']);
    assert.deepEqual(ids({ kind: 'serviceId', serviceId: "x' OR 1=1 --" }), []);
  });

  it('geçersiz sorguyu reddeder', () => {
    assert.throws(() =>
      DataReader.modsGroupActivity(db, {
        conversationId: 'g1',
        sinceMs: -1,
        limit: 10,
      })
    );
    assert.throws(() =>
      DataReader.modsGroupMemberMessages(db, {
        conversationId: 'g1',
        author: { kind: 'me' },
        limit: 1000,
      })
    );
  });
});
