// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// 'groups' grubunun saf mantığı (test edilir): takma adlar (159), üye
// listesi sıralama (160), sistem mesajı süzgeci (169).

export const SETTING_ALIASES = 'groups.aliases';
export const SETTING_ALIAS_MODE = 'groups.alias-mode';
export const SETTING_HIDDEN_SYSTEM = 'groups.hidden-system';

export const MAX_ALIAS_LENGTH = 40;

// --- 159: grup içi yerel takma adlar -----------------------------------------

/** groupConversationId -> memberConversationId -> takma ad */
export type AliasMap = Readonly<
  Record<string, Readonly<Record<string, string>>>
>;

export type AliasMode = 'beside' | 'replace';
export const DEFAULT_ALIAS_MODE: AliasMode = 'beside';

export function parseAliases(raw: unknown): AliasMap {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const result: Record<string, Record<string, string>> = {};
  for (const [groupId, members] of Object.entries(raw)) {
    if (!members || typeof members !== 'object' || Array.isArray(members)) {
      continue;
    }
    for (const [memberId, alias] of Object.entries(members)) {
      const clean = normalizeAlias(alias);
      if (clean) {
        result[groupId] = { ...result[groupId], [memberId]: clean };
      }
    }
  }
  return result;
}

export function normalizeAlias(value: unknown): string {
  if (typeof value !== 'string') {
    return '';
  }
  // Kontrol karakterlerini at, boşlukları sadeleştir.
  return Array.from(
    value
      .replace(/[\p{Cc}\p{Cf}]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  )
    .slice(0, MAX_ALIAS_LENGTH)
    .join('');
}

export function setAlias(
  map: AliasMap,
  groupId: string,
  memberId: string,
  alias: string
): AliasMap {
  const clean = normalizeAlias(alias);
  const members: Record<string, string> = { ...map[groupId] };
  delete members[memberId];
  if (clean) {
    members[memberId] = clean;
  }
  const result: Record<string, Readonly<Record<string, string>>> = { ...map };
  delete result[groupId];
  if (Object.keys(members).length > 0) {
    result[groupId] = members;
  }
  return result;
}

export function formatAuthorTitle(
  title: string,
  alias: string | undefined,
  mode: unknown
): string {
  if (!alias) {
    return title;
  }
  return mode === 'replace' ? alias : `${title} (${alias})`;
}

// --- 160: üye listesi arama ve sıralama ---------------------------------------

export type MemberSort = 'name' | 'role' | 'joined';

export type MemberRow = Readonly<{
  id: string;
  title: string;
  alias: string | undefined;
  isAdmin: boolean;
  /** Grup revizyonu; küçük olan önce katılmış. */
  joinedAtVersion: number;
}>;

const collator = new Intl.Collator('tr', { sensitivity: 'base' });

export function filterAndSortMembers<T extends MemberRow>(
  members: ReadonlyArray<T>,
  query: string,
  sort: MemberSort
): Array<T> {
  const needle = query.trim().toLocaleLowerCase('tr');
  const byName = (a: MemberRow, b: MemberRow) =>
    collator.compare(a.title, b.title);
  return members
    .filter(
      m =>
        !needle ||
        m.title.toLocaleLowerCase('tr').includes(needle) ||
        (m.alias?.toLocaleLowerCase('tr').includes(needle) ?? false)
    )
    .sort((a, b) => {
      if (sort === 'role' && a.isAdmin !== b.isAdmin) {
        return a.isAdmin ? -1 : 1;
      }
      if (sort === 'joined' && a.joinedAtVersion !== b.joinedAtVersion) {
        return a.joinedAtVersion - b.joinedAtVersion;
      }
      return byName(a, b);
    });
}

// --- 169: sistem mesajlarını gizleme ------------------------------------------

export const SYSTEM_CATEGORIES = [
  { id: 'join', label: 'Katıldı / eklendi / davet edildi' },
  { id: 'leave', label: 'Ayrıldı / çıkarıldı' },
  { id: 'info', label: 'Grup adı, fotoğrafı, açıklaması değişti' },
  { id: 'settings', label: 'Yönetici, izin ve grup bağlantısı ayarları' },
  { id: 'timer', label: 'Kaybolan mesaj süresi' },
  { id: 'profile', label: 'Profil adı veya numara değişti' },
  { id: 'safety', label: 'Güvenlik numarası değişti / doğrulandı' },
] as const;

export type SystemCategory = (typeof SYSTEM_CATEGORIES)[number]['id'];

const DETAIL_CATEGORY: Readonly<Record<string, SystemCategory>> = {
  'member-add': 'join',
  'member-add-from-invite': 'join',
  'member-add-from-link': 'join',
  'member-add-from-admin-approval': 'join',
  'pending-add-one': 'join',
  'pending-add-many': 'join',
  'admin-approval-add-one': 'join',
  'member-remove': 'leave',
  'pending-remove-one': 'leave',
  'pending-remove-many': 'leave',
  'admin-approval-remove-one': 'leave',
  'admin-approval-bounce': 'leave',
  title: 'info',
  avatar: 'info',
  description: 'info',
  'member-privilege': 'settings',
  'access-attributes': 'settings',
  'access-members': 'settings',
  'access-invite-link': 'settings',
  'access-member-label': 'settings',
  'group-link-add': 'settings',
  'group-link-reset': 'settings',
  'group-link-remove': 'settings',
  'announcements-only': 'settings',
};

const MESSAGE_CATEGORY: Readonly<Record<string, SystemCategory>> = {
  'timer-notification': 'timer',
  'profile-change': 'profile',
  'change-number-notification': 'profile',
  keychange: 'safety',
  'verified-change': 'safety',
};

export type SystemMessageLike = Readonly<{
  type?: string;
  groupV2Change?: Readonly<{
    details: ReadonlyArray<Readonly<{ type: string }>>;
  }>;
}>;

/** Mesaj gizlenen türlerdense true. Çok parçalı grup değişikliği hepsi gizliyse gizlenir. */
export function isHiddenSystemMessage(
  message: SystemMessageLike,
  hidden: ReadonlyArray<string>
): boolean {
  if (hidden.length === 0 || !message.type) {
    return false;
  }
  if (message.type === 'group-v2-change') {
    const details = message.groupV2Change?.details ?? [];
    return (
      details.length > 0 &&
      details.every(detail => {
        const category = DETAIL_CATEGORY[detail.type];
        return category != null && hidden.includes(category);
      })
    );
  }
  const category = MESSAGE_CATEGORY[message.type];
  return category != null && hidden.includes(category);
}

export type TimelineItemsArgs = Readonly<{
  items: ReadonlyArray<string>;
  messages: Readonly<Record<string, SystemMessageLike | undefined>>;
  oldestUnseenIndex: number | null;
  scrollToIndex: number | null;
}>;

/**
 * Gizlenen sistem mesajlarını zaman tüneli listesinden çıkarır ve Signal'in
 * dizinlerini (okunmamış çizgisi, kaydırma hedefi) yeni listeye taşır. Dizin
 * gizlenen bir öğedeyse ondan sonraki ilk görünen öğeye kayar.
 */
export function filterTimelineItems(
  args: TimelineItemsArgs,
  hidden: ReadonlyArray<string>
): {
  items: ReadonlyArray<string>;
  oldestUnseenIndex: number | null;
  scrollToIndex: number | null;
} {
  const { items, messages, oldestUnseenIndex, scrollToIndex } = args;
  if (hidden.length === 0) {
    return { items, oldestUnseenIndex, scrollToIndex };
  }
  const kept: Array<string> = [];
  // keptBefore[i]: i'den önce tutulan öğe sayısı = i'nin yeni dizini
  const keptBefore: Array<number> = [];
  items.forEach(id => {
    keptBefore.push(kept.length);
    const message = messages[id];
    if (!message || !isHiddenSystemMessage(message, hidden)) {
      kept.push(id);
    }
  });
  const remap = (index: number | null): number | null => {
    if (index == null) {
      return null;
    }
    const next = keptBefore[index];
    return next != null && next < kept.length ? next : null;
  };
  if (kept.length === items.length) {
    return { items, oldestUnseenIndex, scrollToIndex };
  }
  return {
    items: kept,
    oldestUnseenIndex: remap(oldestUnseenIndex),
    scrollToIndex: remap(scrollToIndex),
  };
}

// --- 161: en aktif üyeler ------------------------------------------------------

export const ACTIVITY_DAYS = [7, 30, 90, 365] as const;
