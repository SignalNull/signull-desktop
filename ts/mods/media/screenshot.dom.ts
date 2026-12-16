// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil
// oxlint-disable signal-desktop/enforce-file-suffix -- IPC köprüsü (settings.sandbox.ts) bilinçli

// 60: bölge seçen ekran görüntüsü. Ctrl+Alt+S veya panel düğmesi: ekran
// alınır, üstüne tam pencere bir katman açılır, sürükleyerek bölge seçilir,
// kırpılan PNG seçili sohbetin composer'ına eklenir. Esc iptal eder.
import { createLogger } from '../../logging/log.std.ts';
import type { Mod } from '../runner.std.ts';
import { getModSetting, invokeMod } from '../settings.sandbox.ts';
import { attachToComposer, getSelectedConversationId } from './composer.dom.ts';
import { SETTINGS, selectionToImageRect } from './media.std.ts';

const log = createLogger('mods:media:screenshot');

let active = false;

async function loadImage(url: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.className = 'ModsScreenshot__Image';
  img.alt = '';
  img.draggable = false;
  img.src = url;
  await img.decode();
  return img;
}

async function crop(
  img: HTMLImageElement,
  rect: Readonly<{ x: number; y: number; w: number; h: number }>
): Promise<File> {
  const canvas = document.createElement('canvas');
  canvas.width = rect.w;
  canvas.height = rect.h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas yok');
  }
  ctx.drawImage(img, rect.x, rect.y, rect.w, rect.h, 0, 0, rect.w, rect.h);
  const blob = await new Promise<Blob | null>(resolve =>
    canvas.toBlob(resolve, 'image/png')
  );
  if (!blob) {
    throw new Error('PNG oluşturulamadı');
  }
  return new File([blob], 'ekran-goruntusu.png', { type: 'image/png' });
}

function selectRegion(img: HTMLImageElement): Promise<File | null> {
  return new Promise((resolve, reject) => {
    const overlay = document.createElement('div');
    overlay.className = 'ModsScreenshot';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-label', 'Ekran görüntüsü bölgesi seç');
    overlay.tabIndex = -1;
    const box = document.createElement('div');
    box.className = 'ModsScreenshot__Selection';
    const hint = document.createElement('p');
    hint.className = 'ModsScreenshot__Hint';
    hint.textContent =
      'Sürükle · 1 Başlığı kırp · 2 Görev çubuğunu kırp · 3 İkisini kırp · Enter Onayla · Esc İptal';
    overlay.append(img, box, hint);

    let start: { x: number; y: number } | undefined;
    const done = (result: File | null | Error) => {
      overlay.remove();
      document.removeEventListener('keydown', onKey, true);
      if (result instanceof Error) {
        reject(result);
      } else {
        resolve(result);
      }
    };
    let preset: { x: number; y: number } | undefined;
    const onKey = (event: KeyboardEvent) => {
      if (['1', '2', '3'].includes(event.key)) {
        event.preventDefault();
        event.stopPropagation();
        const scale = Math.min(
          overlay.clientHeight / img.naturalHeight,
          overlay.clientWidth / img.naturalWidth
        );
        const x = (overlay.clientWidth - img.naturalWidth * scale) / 2;
        const y = (overlay.clientHeight - img.naturalHeight * scale) / 2;
        start = {
          x,
          y: y + (event.key === '2' ? 0 : img.naturalHeight * scale * 0.055),
        };
        preset = {
          x: overlay.clientWidth - x,
          y:
            overlay.clientHeight -
            y -
            (event.key === '1' ? 0 : img.naturalHeight * scale * 0.065),
        };
        draw(preset);
        return;
      }
      if (event.key === 'Enter' && preset && start) {
        event.preventDefault();
        event.stopPropagation();
        overlay.dispatchEvent(
          new PointerEvent('pointerup', {
            clientX: preset.x,
            clientY: preset.y,
          })
        );
        preset = undefined;
        return;
      }
      if (event.key === 'Escape') {
        event.stopPropagation();
        event.preventDefault();
        done(null);
      }
    };
    const draw = (end: { x: number; y: number }) => {
      if (!start) {
        return;
      }
      box.style.display = 'block';
      box.style.left = `${Math.min(start.x, end.x)}px`;
      box.style.top = `${Math.min(start.y, end.y)}px`;
      box.style.width = `${Math.abs(end.x - start.x)}px`;
      box.style.height = `${Math.abs(end.y - start.y)}px`;
    };

    overlay.addEventListener('pointerdown', event => {
      preset = undefined;
      overlay.setPointerCapture(event.pointerId);
      start = { x: event.clientX, y: event.clientY };
      draw(start);
    });
    overlay.addEventListener(
      'pointermove',
      event => !preset && draw({ x: event.clientX, y: event.clientY })
    );
    overlay.addEventListener('pointerup', async event => {
      if (!start) {
        return;
      }
      const rect = selectionToImageRect(
        start,
        { x: event.clientX, y: event.clientY },
        { width: overlay.clientWidth, height: overlay.clientHeight },
        { width: img.naturalWidth, height: img.naturalHeight }
      );
      start = undefined;
      if (!rect) {
        box.style.display = 'none';
        return;
      }
      try {
        done(await crop(img, rect));
      } catch (error) {
        done(error instanceof Error ? error : new Error(String(error)));
      }
    });

    document.addEventListener('keydown', onKey, true);
    document.body.append(overlay);
    overlay.focus();
  });
}

export async function takeScreenshot(): Promise<void> {
  if (active) {
    return;
  }
  if (!getSelectedConversationId()) {
    throw new Error('Önce bir sohbet aç');
  }
  active = true;
  let url: string | undefined;
  try {
    const png = await invokeMod<Uint8Array<ArrayBuffer>>(
      'mods:media:capture-screen'
    );
    url = URL.createObjectURL(new Blob([png], { type: 'image/png' }));
    const img = await loadImage(url);
    const file = await selectRegion(img);
    if (file) {
      attachToComposer(file);
    }
  } finally {
    active = false;
    if (url) {
      URL.revokeObjectURL(url);
    }
  }
}

async function shortcut(): Promise<void> {
  try {
    await takeScreenshot();
  } catch (error) {
    log.error('ekran görüntüsü alınamadı', error);
  }
}

export const screenshotMod: Mod = {
  id: 'media.screenshot',
  start() {
    document.addEventListener('keydown', event => {
      if (
        (event.ctrlKey || event.metaKey) &&
        event.altKey &&
        !event.shiftKey &&
        event.code === 'KeyS' &&
        getModSetting(SETTINGS.screenshot, false)
      ) {
        event.preventDefault();
        void shortcut();
      }
    });
  },
};
