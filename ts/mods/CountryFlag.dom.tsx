// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- bağımsız mod
import type { JSX } from 'react';
import { getRegionCodeForNumber } from '../util/libphonenumberUtil.std.ts';

export function CountryFlag({
  region,
  number,
}: Readonly<{ region?: string; number?: string }>): JSX.Element | null {
  const code = region ?? (number ? getRegionCodeForNumber(number) : '');
  if (!/^[A-Z]{2}$/.test(code) || code === 'ZZ') return null;
  const firstIndicator = 0x1f1e6 - 65;
  return (
    <span className="ModsCountryFlag" aria-hidden="true">
      {String.fromCodePoint(
        firstIndicator + code.charCodeAt(0),
        firstIndicator + code.charCodeAt(1)
      )}
    </span>
  );
}
