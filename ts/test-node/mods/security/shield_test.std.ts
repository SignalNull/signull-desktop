// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

import { assert } from 'chai';

import {
  computeSecurityScore,
  decideNetworkGate,
  detectVpnInterfaces,
  notificationShieldLevel,
  parseChatList,
  parseIncognitoSnapshot,
  proxyHost,
  shieldTitle,
  toggleChat,
} from '../../../mods/security/shield/shield.std.ts';
import {
  applyNotificationShield,
  connectShieldHooks,
  isNotificationBlockedByShield,
  isReceiptBlockedByShield,
  isTypingBlockedByShield,
} from '../../../mods/security/shield/hooks.std.ts';
import { NotificationType } from '../../../types/notifications.std.ts';
import { ReceiptType } from '../../../types/Receipt.std.ts';

describe('mods/security/shield', () => {
  it('sohbet listesi doğrulanır ve değiştirilir', () => {
    assert.deepEqual(parseChatList(['a', 1, '', 'x'.repeat(200), 'b']), [
      'a',
      'b',
    ]);
    assert.deepEqual(parseChatList('a'), []);
    assert.deepEqual(toggleChat(['a'], 'b', true), ['a', 'b']);
    assert.deepEqual(toggleChat(['a', 'b'], 'a', false), ['b']);
  });

  it('bildirim gizleme seviyesi en sıkı kuralı seçer', () => {
    const options = {
      genericChats: ['g'],
      unlockedOnlyChats: ['u'],
      hideWhenLocked: false,
    };
    assert.equal(notificationShieldLevel('x', true, options), 'full');
    assert.equal(notificationShieldLevel('g', false, options), 'generic-body');
    assert.equal(notificationShieldLevel('u', false, options), 'full');
    assert.equal(notificationShieldLevel('u', true, options), 'hidden');
    assert.equal(
      notificationShieldLevel('g', true, { ...options, hideWhenLocked: true }),
      'hidden'
    );
  });

  it('başlık sade veya noktalı olur', () => {
    const off = { plain: false, dot: false };
    assert.equal(shieldTitle('Signal (3)', off), 'Signal (3)');
    assert.equal(
      shieldTitle('Signal (3)', { plain: true, dot: true }),
      'Signal'
    );
    assert.equal(
      shieldTitle('Signal (12)', { plain: false, dot: true }),
      'Signal (•)'
    );
    assert.equal(shieldTitle('Signal', { plain: true, dot: true }), 'Signal');
  });

  it('VPN arayüzlerini adından ve dış adresinden tanır', () => {
    const up = [{ internal: false }];
    assert.deepEqual(
      detectVpnInterfaces({
        Ethernet: up,
        'Wi-Fi': up,
        NordLynx: up,
        wg0: up,
        tun0: [{ internal: true }],
        'OpenVPN TAP-Windows6': up,
        'vEthernet (WSL)': up,
        Loopback: undefined,
      }),
      ['NordLynx', 'OpenVPN TAP-Windows6', 'wg0']
    );
    assert.deepEqual(detectVpnInterfaces({ Ethernet: up, laptop: up }), []);
  });

  it('ağ kapısı proxy veya VPN yoksa kapanır', () => {
    const base = {
      killSwitch: false,
      vpnOnly: false,
      proxyUrl: undefined,
      vpnInterfaces: [],
    };
    assert.isFalse(decideNetworkGate(base).blocked);
    assert.isTrue(decideNetworkGate({ ...base, killSwitch: true }).blocked);
    assert.isFalse(
      decideNetworkGate({
        ...base,
        killSwitch: true,
        proxyUrl: 'socks5://127.0.0.1:1080',
      }).blocked
    );
    assert.isTrue(decideNetworkGate({ ...base, vpnOnly: true }).blocked);
    assert.isFalse(
      decideNetworkGate({ ...base, vpnOnly: true, vpnInterfaces: ['wg0'] })
        .blocked
    );
  });

  it('proxy adresinden kimlik bilgisi göstermez', () => {
    assert.equal(
      proxyHost('http://user:pass@proxy.example:8080'),
      'http://proxy.example:8080'
    );
    assert.isUndefined(proxyHost(undefined));
  });

  it('gizli mod anlık görüntüsü doğrulanır', () => {
    assert.deepEqual(
      parseIncognitoSnapshot({ readReceipts: true, typingIndicators: false }),
      { readReceipts: true, typingIndicators: false }
    );
    assert.isUndefined(parseIncognitoSnapshot({ readReceipts: 'yes' }));
    assert.isUndefined(parseIncognitoSnapshot(null));
  });

  it('güvenlik puanı bilinmeyenleri saymaz', () => {
    const result = computeSecurityScore({
      appLock: true,
      autoLock: false,
      pin: null,
      registrationLock: null,
      verifiedContacts: 1,
      totalContacts: 4,
      disappearingSeconds: 86_400,
      screenSecurity: true,
    });
    assert.equal(result.max, 5);
    assert.equal(result.score, 3);
    assert.include(
      result.items.map(item => item.detail),
      '1/4 kişi doğrulandı'
    );
  });

  it('kancalar ayarlara ve kilide göre davranır', () => {
    let locked = false;
    const settings: Record<string, unknown> = {
      'security.shield.notify-generic': ['g'],
      'security.shield.notify-off': ['off'],
      'security.shield.no-read-receipts': ['r'],
      'security.shield.no-typing': ['t'],
      'security.shield.notify-hide-locked': true,
    };
    connectShieldHooks({
      getSetting: <T>(key: string, fallback: T) =>
        (settings[key] as T | undefined) ?? fallback,
      isLocked: () => locked,
    });
    const data = {
      type: NotificationType.Message as const,
      conversationId: 'g',
      title: 'Ali',
      body: 'gizli içerik',
      iconUrl: 'x',
      iconAbsolutePath: null,
      silent: false,
      messageId: 'm',
      sentAt: 1,
      storyId: null,
    };
    assert.include(applyNotificationShield(data), {
      title: 'Ali',
      body: 'Yeni mesaj',
    });
    locked = true;
    assert.include(applyNotificationShield({ ...data, conversationId: 'x' }), {
      title: 'Signal',
      body: 'Yeni mesaj',
      iconUrl: null,
    });
    assert.isTrue(isNotificationBlockedByShield('off'));
    assert.isFalse(isNotificationBlockedByShield('g'));
    assert.isTrue(isReceiptBlockedByShield(ReceiptType.Read, 'r'));
    assert.isFalse(isReceiptBlockedByShield(ReceiptType.Delivery, 'r'));
    assert.isTrue(isTypingBlockedByShield('t'));
    assert.isFalse(isTypingBlockedByShield('r'));
  });

  it('gizli sohbet bildirim vermez, kilitli sohbet içeriksiz bildirir', () => {
    connectShieldHooks({
      getSetting: <T>(_key: string, fallback: T) => fallback,
      isLocked: () => false,
      getSecureChats: () => ({ hide: ['hidden'], cover: ['covered'] }),
    });
    const data = {
      type: NotificationType.Message as const,
      conversationId: 'covered',
      title: 'Ayşe',
      body: 'kilitli sohbetteki içerik',
      iconUrl: 'x',
      iconAbsolutePath: null,
      silent: false,
      messageId: 'm',
      sentAt: 1,
      storyId: null,
    };
    assert.include(applyNotificationShield(data), {
      title: 'Signal',
      body: 'Yeni mesaj',
      iconUrl: null,
    });
    assert.include(
      applyNotificationShield({ ...data, conversationId: 'normal' }),
      { title: 'Ayşe', body: 'kilitli sohbetteki içerik' }
    );
    assert.isTrue(isNotificationBlockedByShield('hidden'));
    assert.isFalse(isNotificationBlockedByShield('covered'));
    assert.isFalse(isNotificationBlockedByShield('normal'));
  });
});
