// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil
// oxlint-disable signal-desktop/enforce-file-suffix -- IPC köprüsü (settings.sandbox.ts) bilinçli

// Kilit ekranı (69). React'e bağlı değil: Signal arayüzü yüklenmeden de
// çalışmalı. Kilitliyken body'deki diğer her öğe `inert` yapılır, böylece
// fare, klavye (Tab) ve ekran okuyucu içeriğe ulaşamaz.
import type { Mod } from '../runner.std.ts';
import { invokeMod, onMod, sendMod } from '../settings.sandbox.ts';
import type { LockState, UnlockResult } from './types.std.ts';
import { extendLockScreen } from './lock/lockScreenExtra.dom.ts';

const ACTIVITY_THROTTLE_MS = 15_000;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text != null) {
    node.textContent = text;
  }
  return node;
}

function formatWait(ms: number): string {
  const seconds = Math.ceil(ms / 1000);
  return seconds >= 60
    ? `${Math.ceil(seconds / 60)} dakika`
    : `${seconds} saniye`;
}

function createLockScreen() {
  const root = el('div', 'ModsLockScreen');
  root.id = 'ModsLockScreen';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-labelledby', 'ModsLockScreen__Title');

  const form = el('form', 'ModsLockScreen__Form');
  const title = el('h1', 'ModsLockScreen__Title', 'Signal kilitli');
  title.id = 'ModsLockScreen__Title';
  const label = el('label', 'ModsLockScreen__Label', 'Parola');
  label.htmlFor = 'ModsLockScreen__Password';
  const input = el('input', 'ModsDrawer__Input');
  input.id = 'ModsLockScreen__Password';
  input.type = 'password';
  input.autocomplete = 'current-password';
  input.maxLength = 256;
  input.required = true;
  const error = el('p', 'ModsDrawer__Error');
  error.setAttribute('role', 'alert');
  const submit = el('button', 'ModsDrawer__Button', 'Kilidi aç');
  submit.type = 'submit';
  const osButton = el(
    'button',
    'ModsDrawer__Button ModsDrawer__Button--secondary',
    'Sistem doğrulamasıyla aç'
  );
  osButton.type = 'button';

  form.append(title, label, input, error, submit, osButton);
  root.append(form);
  return { root, form, input, error, submit, osButton };
}

export const lockScreenMod: Mod = {
  id: 'security-lock-screen',
  async start() {
    const ui = createLockScreen();
    // 2. tur: desen, Windows Hello adı, son açılış bilgisi (bkz. lock/).
    const updateExtra = extendLockScreen(ui, result => handleResult(result));
    let state: LockState = await invokeMod<LockState>(
      'mods:security:lock-state'
    );
    const madeInert = new Set<Element>();

    const makeInert = (node: Element) => {
      if (node !== ui.root && !node.hasAttribute('inert')) {
        node.setAttribute('inert', '');
        madeInert.add(node);
      }
    };
    const observer = new MutationObserver(records => {
      for (const record of records) {
        record.addedNodes.forEach(node => {
          if (node instanceof Element) {
            makeInert(node);
          }
        });
      }
      // Sonradan eklenen portallar (dialog vb.) kilit ekranının üstüne çıkmasın.
      if (document.body.lastElementChild !== ui.root) {
        document.body.append(ui.root);
      }
    });

    // Kilitliyken Signal'in belge düzeyindeki kısayolları çalışmasın.
    const blockKeys = (event: KeyboardEvent) => {
      if (!ui.root.contains(event.target as Node | null)) {
        event.preventDefault();
        event.stopImmediatePropagation();
        ui.input.focus();
      }
    };
    const stopBubbling = (event: Event) => event.stopPropagation();
    const keepFocus = (event: FocusEvent) => {
      if (!ui.root.contains(event.target as Node | null)) {
        ui.input.focus();
      }
    };

    const showRetry = (ms: number) => {
      ui.submit.disabled = ms > 0;
      if (ms > 0) {
        ui.error.textContent = `Çok fazla hatalı deneme. ${formatWait(ms)} sonra tekrar dene.`;
        setTimeout(() => {
          ui.submit.disabled = false;
          ui.error.textContent = '';
        }, ms);
      }
    };

    const lock = () => {
      if (ui.root.isConnected) {
        return;
      }
      for (const child of Array.from(document.body.children)) {
        makeInert(child);
      }
      document.body.append(ui.root);
      observer.observe(document.body, { childList: true });
      window.addEventListener('keydown', blockKeys, true);
      ui.root.addEventListener('keydown', stopBubbling);
      document.addEventListener('focusin', keepFocus, true);
      ui.input.value = '';
      ui.error.textContent = '';
      ui.input.focus();
    };

    const unlock = () => {
      if (!ui.root.isConnected) {
        return;
      }
      observer.disconnect();
      window.removeEventListener('keydown', blockKeys, true);
      ui.root.removeEventListener('keydown', stopBubbling);
      document.removeEventListener('focusin', keepFocus, true);
      ui.root.remove();
      madeInert.forEach(node => node.removeAttribute('inert'));
      madeInert.clear();
      ui.input.value = '';
    };

    const apply = (next: LockState) => {
      state = next;
      ui.osButton.hidden = !state.osAuth;
      updateExtra(next);
      if (state.locked) {
        lock();
        showRetry(state.retryAfterMs);
      } else {
        unlock();
      }
    };

    const handleResult = (result: UnlockResult) => {
      if (!result.ok) {
        ui.error.textContent = result.error ?? 'Kilit açılamadı';
        showRetry(result.retryAfterMs);
        ui.input.focus();
      }
    };

    ui.form.addEventListener('submit', async event => {
      event.preventDefault();
      const password = ui.input.value;
      ui.input.value = '';
      ui.submit.disabled = true;
      try {
        handleResult(
          await invokeMod<UnlockResult>('mods:security:unlock', password)
        );
      } finally {
        if (!ui.error.textContent?.startsWith('Çok fazla')) {
          ui.submit.disabled = false;
        }
      }
    });
    ui.osButton.addEventListener('click', async () => {
      handleResult(await invokeMod<UnlockResult>('mods:security:unlock-os'));
    });

    onMod('mods:security:lock-changed', next => apply(next as LockState));
    apply(state);

    // 70: kullanıcı etkinliğini (seyreltilmiş) main'e bildir.
    let lastSent = 0;
    const onActivity = () => {
      const now = Date.now();
      if (!state.locked && now - lastSent > ACTIVITY_THROTTLE_MS) {
        lastSent = now;
        sendMod('mods:security:activity');
      }
    };
    for (const type of ['keydown', 'pointerdown', 'pointermove', 'wheel']) {
      window.addEventListener(type, onActivity, { passive: true });
    }
  },
};
