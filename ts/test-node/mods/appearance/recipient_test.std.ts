// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil
import { assert } from 'chai';

import { isSimilarName } from '../../../mods/appearance/alias.std.ts';

describe('mods/appearance/recipient', () => {
  it('aksan, boşluk ve noktalama farkını benzer sayar', () => {
    assert.isTrue(isSimilarName('Ayşe Yılmaz', 'Ayse Yılmaz.'));
    assert.isTrue(isSimilarName('Ayşe Yılmaz', 'ayşeyılmaz'));
  });
  it('uzun önekleri benzer, kısa önekleri farklı sayar', () => {
    assert.isTrue(isSimilarName('Mehmet Kaya', 'Mehmet Kaya (iş)'));
    assert.isFalse(isSimilarName('Ali', 'Ali Can'));
    assert.isFalse(isSimilarName('Alice Smith', 'Bob Brown'));
    assert.isFalse(isSimilarName('', ''));
  });
});
