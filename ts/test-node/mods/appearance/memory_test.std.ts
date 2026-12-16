// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

import { assert } from 'chai';

import {
  MAX_BUDGET,
  MIN_BUDGET,
  computeImageBudget,
  formatMiB,
} from '../../../mods/appearance/memory.std.ts';

describe('mods/appearance memory', () => {
  it('bütçe boş belleğin 1/16’sı, 32-256 MiB', () => {
    assert.strictEqual(computeImageBudget(0), MIN_BUDGET);
    assert.strictEqual(computeImageBudget(Number.NaN), MIN_BUDGET);
    assert.strictEqual(computeImageBudget(2 * 1024 * 1024), 128 * 1024 * 1024);
    assert.strictEqual(computeImageBudget(64 * 1024 * 1024), MAX_BUDGET);
  });
  it('MiB biçimi', () => {
    assert.strictEqual(formatMiB(5 * 1024 * 1024), '5.0 MiB');
    assert.strictEqual(formatMiB(300 * 1024 * 1024), '300 MiB');
  });
});
