// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil
// oxlint-disable signal-desktop/enforce-file-suffix -- IPC köprüsü (settings.sandbox.ts) bilinçli

// Kilit ekranına (lockScreen.dom.ts) 2. tur eklemeleri: desenle açma (2),
// Windows Hello düğmesinin adı (1), son başarılı açılış ve o zamandan beri
// hatalı deneme sayısı (6).
import { invokeMod } from '../../settings.sandbox.ts';
import type { LockState, UnlockResult } from '../types.std.ts';
import { createPatternGrid } from './patternGrid.dom.ts';
import { MIN_PATTERN_POINTS } from './model.std.ts';

type LockScreenUi = Readonly<{
  form: HTMLFormElement;
  error: HTMLElement;
  osButton: HTMLButtonElement;
}>;

export function formatDateTime(at: number): string {
  return new Date(at).toLocaleString('tr-TR', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export function extendLockScreen(
  ui: LockScreenUi,
  onResult: (result: UnlockResult) => void
): (state: LockState) => void {
  const { osButton } = ui;
  const info = document.createElement('p');
  info.className = 'ModsLockScreen__Info';
  info.id = 'ModsLockScreen__Info';

  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'ModsDrawer__Button ModsDrawer__Button--secondary';
  toggle.textContent = 'Desenle aç';
  toggle.setAttribute('aria-expanded', 'false');

  const panel = document.createElement('div');
  panel.className = 'ModsLockScreen__Pattern';
  panel.hidden = true;
  const confirm = document.createElement('button');
  confirm.type = 'button';
  confirm.className = 'ModsDrawer__Button';
  confirm.textContent = 'Deseni onayla';
  confirm.disabled = true;
  const grid = createPatternGrid('Kilit açma deseni', value => {
    confirm.disabled = value.length < MIN_PATTERN_POINTS;
  });
  panel.append(grid.root, confirm);

  toggle.addEventListener('click', () => {
    panel.hidden = !panel.hidden;
    toggle.setAttribute('aria-expanded', String(!panel.hidden));
    grid.reset();
    if (!panel.hidden) {
      panel.querySelector('button')?.focus();
    }
  });
  confirm.addEventListener('click', async () => {
    const value = grid.value();
    grid.reset();
    confirm.disabled = true;
    const result = await invokeMod<UnlockResult>(
      'mods:security:unlock-pattern',
      value
    );
    onResult(
      result.error === 'Parola yanlış'
        ? { ...result, error: 'Desen yanlış' }
        : result
    );
  });

  ui.form.insertBefore(info, ui.form.children[1] ?? null);
  ui.form.append(toggle, panel);

  let wasLocked = false;
  return state => {
    const extra = state.extra;
    osButton.textContent = `${extra?.osAuthName ?? 'Sistem doğrulaması'} ile aç`;
    toggle.hidden = extra?.pattern !== true;
    if (toggle.hidden) {
      panel.hidden = true;
    }
    const parts: Array<string> = [];
    if (extra?.lastUnlockAt != null) {
      parts.push(`Son açılış: ${formatDateTime(extra.lastUnlockAt)}`);
    }
    if (extra != null) {
      parts.push(
        `Son açılıştan beri hatalı deneme: ${extra.failedSinceUnlock}`
      );
    }
    info.textContent = parts.join(' · ');
    info.hidden = parts.length === 0;
    if (state.locked && !wasLocked) {
      grid.reset();
      panel.hidden = true;
      toggle.setAttribute('aria-expanded', 'false');
    }
    wasLocked = state.locked;
  };
}
