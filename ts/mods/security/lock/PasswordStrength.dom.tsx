// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// 10: parola güç ölçeri (uygulama kilidi, sohbet, sahte ve zorlama parolası).
import type { JSX } from 'react';

import { passwordStrength } from './model.std.ts';

export function PasswordStrengthMeter({
  value,
}: {
  value: string;
}): JSX.Element | null {
  if (!value) {
    return null;
  }
  const strength = passwordStrength(value);
  return (
    <div className="ModsStrength">
      <meter
        className="ModsStrength__Meter"
        min={0}
        max={4}
        low={2}
        high={3}
        optimum={4}
        value={strength.score}
        aria-label="Parola gücü"
      />
      <span className="ModsDrawer__Hint">Parola gücü: {strength.label}</span>
    </div>
  );
}
