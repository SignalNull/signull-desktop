// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Yeni Signal sürümü varken ekranın üstünde "Lütfen uygulamayı güncelleyin"
// çubuğu. Signal bileşenlerine bağlanmaz (upstream değişikliğinden etkilenmez).
import type { Mod } from '../runner.std.ts';
import { invokeMod, onMod } from '../settings.sandbox.ts';
import type { UpdateState } from './version.std.ts';

const BANNER_ID = 'signal-mods-update-banner';

let dismissedVersion: string | undefined;

function remove(): void {
  document.getElementById(BANNER_ID)?.remove();
}

function render(state: UpdateState): void {
  if (!state.available || !state.latest || state.latest === dismissedVersion) {
    remove();
    return;
  }
  const { latest } = state;
  remove();

  const banner = document.createElement('div');
  banner.id = BANNER_ID;
  banner.className = 'SignalModsUpdateBanner';
  banner.setAttribute('role', 'alert');

  const text = document.createElement('span');
  text.className = 'SignalModsUpdateBanner__text';
  text.textContent = state.canRun
    ? `Yeni Signal sürümü çıktı (${latest}). Lütfen uygulamayı güncelleyin.`
    : `Yeni Signal sürümü çıktı (${latest}). Güncelleme betiği bulunamadı: repo'da scripts/update-mods.ps1 -Build -Install çalıştırın.`;

  const actions = document.createElement('div');
  actions.className = 'SignalModsUpdateBanner__actions';

  if (state.canRun) {
    const run = document.createElement('button');
    run.type = 'button';
    run.className = 'SignalModsUpdateBanner__button';
    run.textContent = 'Uygulamayı güncelle';
    run.addEventListener('click', async () => {
      run.disabled = true;
      const result = await invokeMod<{ ok: boolean }>('mods:update:run');
      text.textContent = result.ok
        ? "Güncelleme açılan pencerede hazırlanıyor. Kurulum adımında sizden Signal Mod'u kapatmanız istenecek; verileriniz önce yedeklenir."
        : 'Güncelleme betiği başlatılamadı.';
      if (!result.ok) {
        run.disabled = false;
      }
    });
    actions.append(run);
  }

  const later = document.createElement('button');
  later.type = 'button';
  later.className = 'SignalModsUpdateBanner__later';
  later.textContent = 'Sonra';
  later.addEventListener('click', () => {
    dismissedVersion = latest;
    remove();
  });
  actions.append(later);

  banner.append(text, actions);
  document.body.append(banner);
}

export const updateBannerMod: Mod = {
  id: 'update-banner',
  async start() {
    onMod('mods:update:state', state => render(state as UpdateState));
    render(await invokeMod<UpdateState>('mods:update:state'));
  },
};
