// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil
// oxlint-disable signal-desktop/enforce-file-suffix -- IPC köprüsü (settings.sandbox.ts) bilinçli

// "Kilit" bölümünün renderer modları:
// - 174/175: kilitli sohbet açılınca sohbet alanını örter; gizli sohbet seçiliyse
//   seçimi kaldırır; kilidi açılmış sohbetten çıkınca yeniden kilitler.
// - 9: kilitliyken tepsi simgesi, rozet ve pencere başlığında okunmamış sayısı yok.
// - 7: hatalı deneme uyarısı (main, gerçek açılıştan sonra gönderir).
import { getSelectedConversationId } from '../../../state/selectors/nav.std.ts';
import type { Mod } from '../../runner.std.ts';
import {
  getModSetting,
  invokeMod,
  onMod,
  sendMod,
  subscribeModSettings,
} from '../../settings.sandbox.ts';
import { whenReduxReady } from '../watchers.dom.ts';
import type { LockState, UnlockResult } from '../types.std.ts';
import { LOCK_KEY } from './model.std.ts';
import {
  getSecureChats,
  startSecureChats,
  subscribeSecureChats,
} from './secureChats.dom.ts';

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

function createCover() {
  const root = el('section', 'ModsChatLock');
  root.setAttribute('aria-labelledby', 'ModsChatLock__Title');
  const form = el('form', 'ModsChatLock__Form');
  const title = el('h2', 'ModsChatLock__Title', 'Bu sohbet kilitli');
  title.id = 'ModsChatLock__Title';
  const label = el('label', 'ModsLockScreen__Label', 'Sohbet kilidi parolası');
  label.htmlFor = 'ModsChatLock__Password';
  const input = el('input', 'ModsDrawer__Input');
  input.id = 'ModsChatLock__Password';
  input.type = 'password';
  input.autocomplete = 'current-password';
  input.maxLength = 256;
  input.required = true;
  const error = el('p', 'ModsDrawer__Error');
  error.setAttribute('role', 'alert');
  const submit = el('button', 'ModsDrawer__Button', 'Sohbeti aç');
  submit.type = 'submit';
  form.append(title, label, input, error, submit);
  root.append(form);
  return { root, form, input, error, submit };
}

export const secureChatsMod: Mod = {
  id: 'security-secure-chats',
  async start() {
    await startSecureChats();
    await whenReduxReady();
    const cover = createCover();
    let coveredId: string | undefined;
    const madeInert = new Set<Element>();
    const inertSiblings = (stack: Element) => {
      for (const child of Array.from(stack.children)) {
        if (child !== cover.root && !child.hasAttribute('inert')) {
          child.setAttribute('inert', '');
          madeInert.add(child);
        }
      }
    };
    const observer = new MutationObserver(() => {
      const stack = cover.root.parentElement;
      if (stack) {
        inertSiblings(stack);
      }
    });

    const uncover = () => {
      observer.disconnect();
      cover.root.remove();
      madeInert.forEach(node => node.removeAttribute('inert'));
      madeInert.clear();
      cover.input.value = '';
      cover.error.textContent = '';
      coveredId = undefined;
    };

    cover.form.addEventListener('submit', async event => {
      event.preventDefault();
      const id = coveredId;
      const password = cover.input.value;
      cover.input.value = '';
      if (id == null) {
        return;
      }
      cover.submit.disabled = true;
      try {
        const result = await invokeMod<UnlockResult>(
          'mods:security:lock2:chat-unlock',
          id,
          password
        );
        if (!result.ok) {
          const wait =
            result.retryAfterMs > 0
              ? ` ${Math.ceil(result.retryAfterMs / 1000)} saniye bekle.`
              : '';
          cover.error.textContent = `${result.error ?? 'Açılamadı'}.${wait}`;
          cover.input.focus();
        }
      } finally {
        cover.submit.disabled = false;
      }
    });

    let previous: string | undefined;
    const update = () => {
      const selected = getSelectedConversationId(window.reduxStore.getState());
      const { hide, cover: toCover } = getSecureChats();
      if (previous != null && previous !== selected) {
        sendMod('mods:security:lock2:chat-relock', previous);
      }
      previous = selected;

      if (selected != null && hide.includes(selected)) {
        window.reduxActions.conversations.showConversation({
          conversationId: undefined,
        });
        return;
      }
      const shouldCover = selected != null && toCover.includes(selected);
      if (!shouldCover) {
        if (coveredId != null) {
          uncover();
        }
        return;
      }
      const stack = document.querySelector('.Inbox__conversation-stack');
      if (!stack) {
        return;
      }
      if (coveredId !== selected || cover.root.parentElement !== stack) {
        uncover();
        coveredId = selected;
        stack.append(cover.root);
        inertSiblings(stack);
        observer.observe(stack, { childList: true });
        cover.input.focus();
      }
    };
    window.reduxStore.subscribe(update);
    subscribeSecureChats(update);
    update();
  },
};

export const trayPrivacyMod: Mod = {
  id: 'security-tray-privacy',
  async start() {
    const ipc = window.IPC;
    if (
      typeof ipc?.updateTrayIcon !== 'function' ||
      typeof ipc.setBadgeCount !== 'function'
    ) {
      throw new Error('window.IPC tepsi/rozet fonksiyonları bulunamadı');
    }
    const realTray = ipc.updateTrayIcon;
    const realBadge = ipc.setBadgeCount;
    let tray = 0;
    let badge = 0;
    let locked = (await invokeMod<LockState>('mods:security:lock-state'))
      .locked;
    const isPrivate = () =>
      locked && getModSetting<unknown>(LOCK_KEY.trayPrivate, false) === true;

    ipc.updateTrayIcon = count => {
      tray = count;
      realTray(isPrivate() ? 0 : count);
    };
    ipc.setBadgeCount = count => {
      badge = count;
      realBadge(isPrivate() ? 0 : count);
    };

    // Signal başlığa "(N)" ekliyor; kilitliyken sadece uygulama adı kalsın.
    const fixTitle = () => {
      if (isPrivate() && document.title !== window.getTitle()) {
        document.title = window.getTitle();
      }
    };
    new MutationObserver(fixTitle).observe(document.head, {
      childList: true,
      subtree: true,
      characterData: true,
    });

    const apply = () => {
      realTray(isPrivate() ? 0 : tray);
      realBadge(isPrivate() ? 0 : badge);
      if (isPrivate()) {
        fixTitle();
      } else if (tray > 0) {
        document.title = `${window.getTitle()} (${tray})`;
      }
    };
    onMod('mods:security:lock-changed', next => {
      locked = (next as LockState).locked;
      apply();
    });
    subscribeModSettings(apply);
    apply();
  },
};

export const lockWarningMod: Mod = {
  id: 'security-lock-warning',
  start() {
    onMod('mods:security:lock-warning', count => {
      if (typeof count !== 'number') {
        return;
      }
      document.getElementById('ModsLockWarning')?.remove();
      const banner = el('div', 'ModsLockWarning');
      banner.id = 'ModsLockWarning';
      banner.setAttribute('role', 'alert');
      const text = el(
        'p',
        'ModsLockWarning__Text',
        `Uyarı: son açılıştan beri ${count} başarısız kilit açma denemesi oldu.`
      );
      const close = el('button', 'ModsDrawer__Button', 'Tamam');
      close.type = 'button';
      close.addEventListener('click', () => banner.remove());
      banner.append(text, close);
      document.body.append(banner);
    });
  },
};
