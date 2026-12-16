// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil
// oxlint-disable signal-desktop/enforce-file-suffix -- IPC köprüsü (settings.sandbox.ts) bilinçli

// "Gizlilik kalkanı" renderer modları: kanca bağlantısı, ekran bulanıklığı
// (16/17/176), sohbet uyarı şeridi (69/71), göstergeler (18/81/84/191) ve
// gizli mod (190).
import { getSelectedConversationId } from '../../../state/selectors/nav.std.ts';
import { RecordingState } from '../../../types/AudioRecorder.std.ts';
import type { Mod } from '../../runner.std.ts';
import {
  getModSetting,
  invokeMod,
  onMod,
  setModSetting,
  subscribeModSettings,
} from '../../settings.sandbox.ts';
import type { LockState } from '../types.std.ts';
import { whenReduxReady } from '../watchers.dom.ts';
import { getSecureChats } from '../lock/secureChats.dom.ts';
import { connectShieldHooks } from './hooks.std.ts';
import {
  NAME_CHANGE_WINDOW_MS,
  SHIELD_KEY,
  parseIncognitoSnapshot,
} from './shield.std.ts';
import type { NetworkReport } from './shield.std.ts';

const POLL_MS = 15_000;

const flag = (key: string): boolean =>
  getModSetting<unknown>(key, false) === true;

/** requestAnimationFrame ile seyreltilmiş çağrı (Redux çok sık bildirir). */
function throttled(fn: () => void): () => void {
  let pending = false;
  return () => {
    if (!pending) {
      pending = true;
      requestAnimationFrame(() => {
        pending = false;
        fn();
      });
    }
  };
}

function isPresenting(): boolean {
  const active = window.reduxStore?.getState().calling.activeCallState;
  return active?.state === 'Active' && active.presentingSource != null;
}

let locked = false;

export const shieldHooksMod: Mod = {
  id: 'security-shield-hooks',
  async start() {
    connectShieldHooks({
      getSetting: getModSetting,
      isLocked: () => locked,
      getSecureChats,
    });
    onMod('mods:security:lock-changed', state => {
      locked = (state as LockState).locked;
    });
    try {
      locked = (await invokeMod<LockState>('mods:security:lock-state')).locked;
    } catch {
      // Kilit modu kapalıysa kanal yoktur; o zaman "kilitli değil" say.
      locked = false;
    }
  },
};

// 16: odak dışında bulanık, 17: odak dışında örtülü (Alt+Tab ve görev çubuğu
// önizlemesi pencerenin o anki görüntüsünü gösterir), 176: ekran paylaşırken
// sohbet listesi ve sohbet (Inbox) bulanık; arama ekranı etkilenmez.
export const shieldScreenMod: Mod = {
  id: 'security-shield-screen',
  async start() {
    if (!document.getElementById('app-container')) {
      throw new Error('#app-container bulunamadı');
    }
    const root = document.documentElement;
    let focused = document.hasFocus();
    const update = () => {
      root.classList.toggle(
        'ModsShield--blur',
        !focused && flag(SHIELD_KEY.blurBackground)
      );
      root.classList.toggle(
        'ModsShield--cover',
        !focused && flag(SHIELD_KEY.hidePreview)
      );
      root.classList.toggle(
        'ModsShield--share',
        flag(SHIELD_KEY.blurScreenShare) && isPresenting()
      );
    };
    window.addEventListener('blur', () => {
      focused = false;
      update();
    });
    window.addEventListener('focus', () => {
      focused = true;
      update();
    });
    subscribeModSettings(update);
    update();
    await whenReduxReady();
    window.reduxStore.subscribe(throttled(update));
  },
};

function bannerLines(): ReadonlyArray<string> {
  const state = window.reduxStore.getState();
  const id = getSelectedConversationId(state);
  const convo =
    id == null ? undefined : state.conversations.conversationLookup[id];
  if (!convo || convo.type !== 'direct' || convo.isMe) {
    return [];
  }
  const lines: Array<string> = [];
  const changedAt = convo.profileLastUpdatedAt;
  if (
    flag(SHIELD_KEY.nameChangeWarning) &&
    changedAt != null &&
    Date.now() - changedAt < NAME_CHANGE_WINDOW_MS
  ) {
    lines.push(
      `Dikkat: bu kişi profil adını ${new Date(changedAt).toLocaleDateString('tr-TR')} tarihinde değiştirdi. Tanıdığın biri gibi görünüyorsa güvenlik numarasını doğrula.`
    );
  }
  if (flag(SHIELD_KEY.unverifiedBadge) && !convo.isVerified) {
    lines.push('Güvenlik numarası doğrulanmadı');
  }
  return lines;
}

// 69/71: sohbet başlığının altında şerit. Metin textContent ile basılır.
export const shieldBannerMod: Mod = {
  id: 'security-shield-banner',
  async start() {
    await whenReduxReady();
    const banner = document.createElement('div');
    banner.className = 'ModsShield__Banner';
    banner.setAttribute('role', 'status');
    let shown = '';
    const render = () => {
      const lines = bannerLines();
      const header = document.querySelector('.ConversationView__header');
      if (lines.length === 0 || !header) {
        banner.remove();
        shown = '';
        return;
      }
      const text = lines.join('\n');
      if (text !== shown) {
        shown = text;
        banner.replaceChildren(
          ...lines.map(line => {
            const row = document.createElement('p');
            row.className = 'ModsShield__BannerLine';
            row.textContent = line;
            return row;
          })
        );
      }
      if (banner.parentElement !== header || header.lastChild !== banner) {
        header.append(banner);
      }
    };
    window.reduxStore.subscribe(throttled(render));
    subscribeModSettings(render);
    render();
  },
};

type CaptureStatus = Readonly<{
  supported: boolean;
  contentProtected: boolean;
}>;

function indicatorTexts(
  network: NetworkReport | undefined,
  capture: CaptureStatus | undefined
): ReadonlyArray<string> {
  const state = window.reduxStore.getState();
  const texts: Array<string> = [];
  if (flag(SHIELD_KEY.mediaIndicator)) {
    const active = state.calling.activeCallState;
    if (active?.state === 'Active' && active.hasLocalVideo) {
      texts.push('Kamera açık');
    }
    if (
      (active?.state === 'Active' && active.hasLocalAudio) ||
      state.audioRecorder.recordingState === RecordingState.Recording
    ) {
      texts.push('Mikrofon açık');
    }
  }
  if (flag(SHIELD_KEY.captureWarning)) {
    if (isPresenting()) {
      texts.push('Ekranını paylaşıyorsun');
    }
    if (capture?.supported && !capture.contentProtected) {
      texts.push('Ekran güvenliği kapalı');
    }
  }
  if (flag(SHIELD_KEY.proxyIndicator) && network) {
    if (network.gate.blocked) {
      texts.push('Ağ kapısı kapalı: bağlantı yok');
    } else {
      texts.push(network.proxy ? 'Proxy üzerinden' : 'Doğrudan bağlantı');
    }
  }
  if (
    flag(SHIELD_KEY.vpnWarning) &&
    network &&
    network.vpnInterfaces.length === 0
  ) {
    texts.push('VPN bağlı değil');
  }
  if (parseIncognitoSnapshot(getModSetting(SHIELD_KEY.incognito, null))) {
    texts.push('Gizli mod');
  }
  return texts;
}

// 18/81/84/191 ve gizli mod: sağ altta küçük göstergeler.
export const shieldIndicatorMod: Mod = {
  id: 'security-shield-indicators',
  async start() {
    await whenReduxReady();
    const box = document.createElement('div');
    box.className = 'ModsShield__Indicators';
    box.setAttribute('role', 'status');
    box.setAttribute('aria-live', 'polite');
    document.body.append(box);

    let network: NetworkReport | undefined;
    let capture: CaptureStatus | undefined;
    let shown = '';
    const render = () => {
      const texts = indicatorTexts(network, capture);
      const key = texts.join('|');
      if (key === shown) {
        return;
      }
      shown = key;
      box.replaceChildren(
        ...texts.map(text => {
          const pill = document.createElement('span');
          pill.className = 'ModsShield__Pill';
          pill.textContent = text;
          return pill;
        })
      );
    };
    const poll = async () => {
      try {
        if (flag(SHIELD_KEY.proxyIndicator) || flag(SHIELD_KEY.vpnWarning)) {
          network = await invokeMod<NetworkReport>(
            'mods:security:shield-network'
          );
        }
        if (flag(SHIELD_KEY.captureWarning)) {
          capture = await invokeMod<CaptureStatus>(
            'mods:security:shield-capture'
          );
        }
      } finally {
        render();
      }
    };
    window.reduxStore.subscribe(throttled(render));
    subscribeModSettings(() => {
      void poll();
    });
    setInterval(() => {
      void poll();
    }, POLL_MS);
    await poll();
  },
};

// 190: Signal'in global "okundu" ve "yazıyor" ayarları (Ayarlar > Gizlilik ile
// aynı yol: items + hesap kaydı değişikliği, bağlı cihazlarla eşitlenir).
function putPrivacySettings(
  readReceipts: boolean,
  typingIndicators: boolean
): void {
  const { putItem } = window.reduxActions.items;
  putItem('read-receipt-setting', readReceipts);
  putItem('typingIndicators', typingIndicators);
  const account = window.ConversationController.getOurConversationOrThrow();
  account.captureChange('read-receipt-setting');
  account.captureChange('typingIndicators');
}

export function isIncognito(): boolean {
  return (
    parseIncognitoSnapshot(getModSetting(SHIELD_KEY.incognito, null)) != null
  );
}

export async function setIncognito(on: boolean): Promise<void> {
  await whenReduxReady();
  const saved = parseIncognitoSnapshot(
    getModSetting(SHIELD_KEY.incognito, null)
  );
  if (on && !saved) {
    const { items } = window.reduxStore.getState();
    await setModSetting(SHIELD_KEY.incognito, {
      readReceipts: items['read-receipt-setting'] === true,
      typingIndicators: items.typingIndicators === true,
    });
    putPrivacySettings(false, false);
  } else if (!on && saved) {
    putPrivacySettings(saved.readReceipts, saved.typingIndicators);
    await setModSetting(SHIELD_KEY.incognito, null);
  }
}

export const shieldIncognitoMod: Mod = {
  id: 'security-shield-incognito',
  start() {
    window.addEventListener('keydown', event => {
      if (
        flag(SHIELD_KEY.incognitoShortcut) &&
        (event.ctrlKey || event.metaKey) &&
        event.shiftKey &&
        !event.altKey &&
        event.code === 'KeyN'
      ) {
        event.preventDefault();
        void setIncognito(!isIncognito());
      }
    });
  },
};

export const shieldRendererMods: ReadonlyArray<Mod> = [
  shieldHooksMod,
  shieldScreenMod,
  shieldBannerMod,
  shieldIndicatorMod,
  shieldIncognitoMod,
];
