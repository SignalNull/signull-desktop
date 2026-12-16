// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

import { assert } from 'chai';

import { runMods, summarizeModError } from '../../mods/runner.std.ts';

const silentLog = { info: () => undefined, error: () => undefined };

describe('mods/runner', () => {
  it('bozuk bir mod diğerlerini durdurmaz', async () => {
    let started = false;
    const results = await runMods(
      [
        {
          id: 'broken',
          start: () => {
            throw new Error('upstream changed');
          },
        },
        {
          id: 'rejects',
          start: () => Promise.reject(new Error('async fail')),
        },
        {
          id: 'works',
          start: () => {
            started = true;
          },
        },
      ],
      silentLog
    );

    assert.isTrue(started);
    assert.deepEqual(
      results.map(({ id, ok, status }) => ({ id, ok, status })),
      [
        { id: 'broken', ok: false, status: 'failed' },
        { id: 'rejects', ok: false, status: 'failed' },
        { id: 'works', ok: true, status: 'ok' },
      ]
    );
    assert.strictEqual(results[0]?.error, 'Error: upstream changed');
  });

  it('kapalı modu başlatmaz', async () => {
    let started = false;
    const results = await runMods(
      [
        {
          id: 'off',
          start: () => {
            started = true;
          },
        },
      ],
      silentLog,
      { disabled: new Set(['off']) }
    );
    assert.isFalse(started);
    assert.deepEqual(results, [{ id: 'off', ok: false, status: 'disabled' }]);
  });

  it('hata özetinde kişisel veri yok', () => {
    const summary = summarizeModError(
      new Error(
        'ENOENT C:\\Users\\ali\\x.json ali@example.com +90 555 123 45 67\nstack'
      )
    );
    assert.notInclude(summary, 'ali');
    assert.notInclude(summary, '555');
    assert.notInclude(summary, 'stack');
    assert.isAtMost(summarizeModError(new Error('x'.repeat(500))).length, 160);
  });

  it('bekleyen modları bildirir: başlamadan önce ve bitince (65)', async () => {
    const events: Array<string> = [];
    await runMods(
      [
        { id: 'a', start: () => Promise.resolve() },
        {
          id: 'b',
          start: () => {
            throw new Error('x');
          },
        },
        { id: 'off', start: () => undefined },
      ],
      silentLog,
      {
        disabled: new Set(['off']),
        onStart: id => events.push(`+${id}`),
        onSettled: id => events.push(`-${id}`),
      }
    );
    assert.sameMembers(events, ['+a', '-a', '+b', '-b']);
    assert.isBelow(events.indexOf('+a'), events.indexOf('-a'));
  });
});
