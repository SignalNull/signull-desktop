// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil
// oxlint-disable signal-desktop/enforce-file-suffix -- IPC köprüsü (settings.sandbox.ts) bilinçli

// 37: "Son sohbete dön". Redux'taki seçili sohbeti izleyip ziyaret geçmişi
// tutar; geri dönüş Signal'in kendi showConversation eylemiyle yapılır.
import { useSyncExternalStore } from 'react';

import { getSelectedConversationId } from '../../state/selectors/nav.std.ts';
import type { Mod } from '../runner.std.ts';
import { getModSetting } from '../settings.sandbox.ts';
import { SETTING, popHistory, pushHistory } from './model.std.ts';

let stack: ReadonlyArray<string> = [];
const listeners = new Set<() => void>();
let returningTo: string | undefined;

function setStack(next: ReadonlyArray<string>): void {
  if (next !== stack) {
    stack = next;
    listeners.forEach(fn => fn());
  }
}

function currentConversationId(): string | undefined {
  return getSelectedConversationId(window.reduxStore.getState());
}

export function goBack(): boolean {
  const { target, stack: rest } = popHistory(stack, currentConversationId());
  setStack(rest);
  if (target == null) {
    return false;
  }
  returningTo = target;
  window.reduxActions.conversations.showConversation({
    conversationId: target,
  });
  return true;
}

export function useCanGoBack(): boolean {
  return useSyncExternalStore(
    fn => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => stack.some(id => id !== currentConversationId())
  );
}

function isMacTextField(target: EventTarget | null): boolean {
  // macOS'ta Option+Sol metinde kelime atlar; onu bozma.
  return (
    navigator.platform.startsWith('Mac') &&
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      target.tagName === 'INPUT' ||
      target.tagName === 'TEXTAREA')
  );
}

export const historyMod: Mod = {
  id: 'chatlist-history',
  async start() {
    // Redux, hesap yüklendikten sonra kurulur; DOMContentLoaded'dan geç gelir.
    while (window.reduxStore == null) {
      // oxlint-disable-next-line no-await-in-loop -- bilinçli bekleme döngüsü
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    const store = window.reduxStore;
    const actions = window.reduxActions;
    if (
      store.getState().nav?.selectedLocation == null ||
      typeof actions?.conversations?.showConversation !== 'function'
    ) {
      throw new Error('reduxStore.nav veya showConversation yok');
    }
    let previous = currentConversationId();
    store.subscribe(() => {
      const current = currentConversationId();
      if (current === previous) {
        return;
      }
      if (previous != null && returningTo !== current) {
        setStack(pushHistory(stack, previous));
      }
      returningTo = undefined;
      previous = current;
      listeners.forEach(fn => fn());
    });

    window.addEventListener(
      'keydown',
      event => {
        if (
          event.key !== 'ArrowLeft' ||
          !event.altKey ||
          event.ctrlKey ||
          event.metaKey ||
          event.shiftKey ||
          !getModSetting<boolean>(SETTING.backButton, false) ||
          isMacTextField(event.target)
        ) {
          return;
        }
        if (goBack()) {
          event.preventDefault();
          event.stopPropagation();
        }
      },
      true
    );
  },
};
