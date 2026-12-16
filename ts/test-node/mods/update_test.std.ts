// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil
import { assert } from 'chai';

import {
  isNewerVersion,
  parseLatestYmlVersion,
} from '../../mods/update/version.std.ts';

describe('mods/update', () => {
  it('latest.yml sürümünü okur', () => {
    const yml = [
      'version: 8.39.0',
      'files:',
      '  - url: signal-desktop-win-8.39.0.exe',
      "releaseDate: '2026-12-20T00:00:00.000Z'",
    ].join('\n');
    assert.strictEqual(parseLatestYmlVersion(yml), '8.39.0');
    assert.strictEqual(parseLatestYmlVersion("version: '8.40.1'"), '8.40.1');
  });

  it('beta ve bozuk manifesti reddeder', () => {
    assert.isUndefined(parseLatestYmlVersion('version: 8.39.0-beta.1'));
    assert.isUndefined(parseLatestYmlVersion('<html>hata</html>'));
    assert.isUndefined(parseLatestYmlVersion(''));
  });

  it('sürümleri sayısal karşılaştırır', () => {
    assert.isTrue(isNewerVersion('8.39.0', '8.38.0'));
    assert.isTrue(isNewerVersion('8.38.10', '8.38.9'));
    assert.isTrue(isNewerVersion('9.0.0', '8.99.99'));
    assert.isFalse(isNewerVersion('8.38.0', '8.38.0'));
    assert.isFalse(isNewerVersion('8.37.5', '8.38.0'));
    assert.isFalse(isNewerVersion('bozuk', '8.38.0'));
  });
});
