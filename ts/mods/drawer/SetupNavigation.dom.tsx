// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- bağımsız mod
// oxlint-disable signal-desktop/enforce-file-suffix -- Signal ana penceresi
import { useEffect, useState, useRef } from 'react';
import { AppViewType } from '../../types/app.std.ts';
import { invokeMod, sendMod } from '../settings.sandbox.ts';
import type { JSX } from 'react';
export function SetupNavigation({
  view,
}: {
  view: AppViewType;
}): JSX.Element | null {
  const [mode, setMode] = useState<'phone' | 'qr' | null>(null);
  const started = useRef(false);
  useEffect(() => {
    async function load(): Promise<void> {
      try {
        setMode(await invokeMod<'qr' | 'phone' | null>('mods:profiles:setup'));
      } catch {
        setMode(null);
      }
    }
    void load();
  }, []);
  useEffect(() => {
    if (
      !mode ||
      started.current ||
      !(view === AppViewType.EntryPoint || view === AppViewType.Installer)
    )
      return;
    started.current = true;
    if (mode === 'phone') window.reduxActions.app.openStandalone();
    else if (view === AppViewType.EntryPoint)
      window.reduxActions.installer.startInstaller();
  }, [mode, view]);
  return mode ? (
    <button
      type="button"
      className="ModsSetupBack"
      onClick={() => sendMod('mods:profiles:back')}
    >
      Hesaplara dön
    </button>
  ) : null;
}
