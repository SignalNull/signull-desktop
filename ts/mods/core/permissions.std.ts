// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- bağımsız mod
// Bu sürümle gelen modların sabit başlangıç beyanı. Yeni izinleri yalnızca changes içine ekleyin.
const baseline = new Map<string, string>();
for (const [flags, names] of [
  [
    '',
    'appearance-power calls.gate calls.ptt messages-confetti security-lock-screen security-lock-warning security-shield-banner security-shield-indicators security-shield-screen security-tray-privacy sync-backlog-progress update-banner',
  ],
  [
    'f',
    'settings appearance-background appearance-icons notifications.sound media.gifs media.capture media.exif security-lock security-lock-extras security-shield-clear-cache security-shield-data-report security-shield-window security-shield-capture security-screenshare-default sync-flags theme-applier',
  ],
  ['n', 'security-shield-network security-proxy'],
  ['fn', 'core-main profiles studio-links themes update-notifier'],
  [
    'm',
    'appearance appearance-layout chatlist-appearance chatlist-history groups.hooks messages-prefs notifications.hooks organize.chat-theme organize.snippets privacy search.find-in-chat security-chat-protection-watch security-secure-chats security-shield-hooks studio sync-task-removal',
  ],
  [
    'fm',
    'media.folder media.lightbox media.screenshot privacy-vault security-chat-protection sync-backlog-stats',
  ],
  ['mn', 'organize.bulk-select security-shield-incognito'],
  ['fmn', 'media.tts devtools devtools-renderer'],
] as const)
  for (const id of names.split(' ')) baseline.set(id, flags);

const changes = new Map<string, string>();
export const permissionKey = 'core.permission-grants';
const labels = { f: 'Dosya', m: 'Mesaj', n: 'Ağ' } as const;
export function permissionReview(
  id: string,
  grants: unknown,
  flags = changes.get(id) ?? baseline.get(id) ?? 'fmn'
): { access: string; pending: Array<{ key: string; label: string }> } {
  const previous = baseline.get(id) ?? '';
  const granted = Array.isArray(grants) ? grants : [];
  const keys = (['f', 'm', 'n'] as const).filter(k => flags.includes(k));
  const pending = keys.filter(
    k => !previous.includes(k) && !granted.includes(id + ':' + k)
  );
  return {
    access:
      keys.map(k => labels[k]).join(' · ') ||
      'Dosya, mesaj veya ağ erişimi beyan edilmedi',
    pending: pending.map(k => ({ label: labels[k], key: id + ':' + k })),
  };
}
const details = {
  f: 'Diskte dosya okuyabilir veya yazabilir (ör. dışa aktarma, önbellek, seçtiğin klasör).',
  m: 'Sohbet ve mesaj verilerini (içerik, ekler, kişiler) okuyabilir.',
  n: 'İnternete veya yerel ağa bağlantı kurabilir.',
} as const;

export type PermissionCardItem = Readonly<{
  label: string;
  detail: string;
  /** Bu sürümle birlikte gelen veya daha önce onaylanmış: yeniden sorulmaz. */
  approved: boolean;
  key: string;
}>;

/** 61: izin kartı. Beyan edilen her erişim, açıklaması ve onay durumu. */
export function permissionCard(
  id: string,
  grants: unknown,
  flags = changes.get(id) ?? baseline.get(id) ?? 'fmn'
): ReadonlyArray<PermissionCardItem> {
  const pending = new Set(
    permissionReview(id, grants, flags).pending.map(p => p.key)
  );
  return (['f', 'm', 'n'] as const)
    .filter(k => flags.includes(k))
    .map(k => ({
      label: labels[k],
      detail: details[k],
      approved: !pending.has(id + ':' + k),
      key: id + ':' + k,
    }));
}

export function withPermissionGate(
  ids: ReadonlyArray<{ readonly id: string }>,
  disabled: ReadonlySet<string>,
  grants: unknown
): ReadonlySet<string> {
  const blocked = new Set(disabled);
  for (const { id } of ids)
    if (permissionReview(id, grants).pending.length) blocked.add(id);
  return blocked;
}
