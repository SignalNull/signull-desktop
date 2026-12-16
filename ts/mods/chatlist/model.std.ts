// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Sohbet listesi modlarının saf mantığı: ayar doğrulama, etiket filtresi,
// elle sıralama, geri geçmişi, etiket şeridi CSS'i. Ayarlar mods.json'dan
// gelir; elle düzenlenmiş olabilir, bu yüzden her okumada doğrulanır.

export const SETTING = {
  autohide: 'chatlist.autohide',
  verticalFolders: 'chatlist.vertical-folders',
  tagsEnabled: 'chatlist.tags-enabled',
  tags: 'chatlist.tags',
  tagMap: 'chatlist.tag-map',
  tagFilter: 'chatlist.tag-filter',
  manualOrder: 'chatlist.manual-order',
  order: 'chatlist.order',
  backButton: 'chatlist.back-button',
} as const;

export type ChatTag = Readonly<{ id: string; name: string; color: string }>;
export type TagMap = Readonly<Record<string, ReadonlyArray<string>>>;

export const TAG_COLORS: ReadonlyArray<
  Readonly<{ hex: string; name: string }>
> = [
  { hex: '#e5484d', name: 'Kırmızı' },
  { hex: '#f76b15', name: 'Turuncu' },
  { hex: '#f5b700', name: 'Sarı' },
  { hex: '#30a46c', name: 'Yeşil' },
  { hex: '#12a594', name: 'Turkuaz' },
  { hex: '#0090ff', name: 'Mavi' },
  { hex: '#d6409f', name: 'Pembe' },
  { hex: '#8d8d8d', name: 'Gri' },
];

export const DEFAULT_TAG_COLOR = '#e5484d';
export const MAX_TAGS = 20;
export const MAX_TAG_NAME = 24;
const MAX_TAGGED = 2000;
const MAX_ORDER = 1000;
const MAX_HISTORY = 50;

const TAG_ID = /^[a-z0-9]{1,16}$/;
const COLOR = /^#[0-9a-f]{6}$/i;
// Signal sohbet id'leri UUID; CSS seçicisine girdiği için sıkı tutuyoruz.
const CONVERSATION_ID = /^[A-Za-z0-9_-]{1,64}$/;

export function isConversationId(value: unknown): value is string {
  return typeof value === 'string' && CONVERSATION_ID.test(value);
}

export function parseTags(value: unknown): ReadonlyArray<ChatTag> {
  if (!Array.isArray(value)) {
    return [];
  }
  const seen = new Set<string>();
  const result: Array<ChatTag> = [];
  for (const item of value.slice(0, MAX_TAGS)) {
    if (item == null || typeof item !== 'object') {
      continue;
    }
    const { id, name, color } = item as Record<string, unknown>;
    if (
      typeof id !== 'string' ||
      !TAG_ID.test(id) ||
      seen.has(id) ||
      typeof name !== 'string' ||
      typeof color !== 'string' ||
      !COLOR.test(color)
    ) {
      continue;
    }
    const trimmed = name.trim().slice(0, MAX_TAG_NAME);
    if (!trimmed) {
      continue;
    }
    seen.add(id);
    result.push({ id, name: trimmed, color: color.toLowerCase() });
  }
  return result;
}

/** Sadece var olan etiketlere işaret eden atamaları bırakır. */
export function parseTagMap(
  value: unknown,
  tags: ReadonlyArray<ChatTag>
): TagMap {
  if (value == null || typeof value !== 'object' || Array.isArray(value)) {
    return {};
  }
  const known = new Set(tags.map(t => t.id));
  const result: Record<string, ReadonlyArray<string>> = {};
  for (const [conversationId, ids] of Object.entries(value).slice(
    0,
    MAX_TAGGED
  )) {
    if (!isConversationId(conversationId) || !Array.isArray(ids)) {
      continue;
    }
    const valid = [...new Set(ids)].filter(
      (id): id is string => typeof id === 'string' && known.has(id)
    );
    if (valid.length > 0) {
      result[conversationId] = valid;
    }
  }
  return result;
}

export function parseOrder(value: unknown): ReadonlyArray<string> {
  if (!Array.isArray(value)) {
    return [];
  }
  return [...new Set(value.filter(isConversationId))].slice(0, MAX_ORDER);
}

export function makeTagId(existing: ReadonlyArray<ChatTag>): string {
  const used = new Set(existing.map(t => t.id));
  for (let i = 1; ; i += 1) {
    const id = `t${i}`;
    if (!used.has(id)) {
      return id;
    }
  }
}

export function toggleTag(
  map: TagMap,
  conversationId: string,
  tagId: string
): TagMap {
  const current = map[conversationId] ?? [];
  const next = current.includes(tagId)
    ? current.filter(id => id !== tagId)
    : [...current, tagId];
  const result = { ...map };
  if (next.length === 0) {
    delete result[conversationId];
  } else {
    result[conversationId] = next;
  }
  return result;
}

export function removeTagEverywhere(map: TagMap, tagId: string): TagMap {
  const result: Record<string, ReadonlyArray<string>> = {};
  for (const [conversationId, ids] of Object.entries(map)) {
    const next = ids.filter(id => id !== tagId);
    if (next.length > 0) {
      result[conversationId] = next;
    }
  }
  return result;
}

export function filterByTag<T extends { id: string }>(
  list: ReadonlyArray<T>,
  map: TagMap,
  tagId: string | null
): ReadonlyArray<T> {
  if (tagId == null) {
    return list;
  }
  return list.filter(item => map[item.id]?.includes(tagId));
}

/**
 * Elle sıra: sırada olmayan (yeni) sohbetler Signal'in sırasıyla üstte kalır,
 * kullanıcının yerleştirdikleri onların altında, kayıtlı sırayla.
 */
export function applyManualOrder<T extends { id: string }>(
  list: ReadonlyArray<T>,
  order: ReadonlyArray<string>
): ReadonlyArray<T> {
  if (order.length === 0) {
    return list;
  }
  const rank = new Map(order.map((id, index) => [id, index]));
  const fresh = list.filter(item => !rank.has(item.id));
  const placed = list
    .filter(item => rank.has(item.id))
    .sort((a, b) => (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0));
  return [...fresh, ...placed];
}

/**
 * `displayed` ekrandaki sıra. Seçili sohbeti bir adım kaydırır, yeni sırayı
 * döner (ekranda olmayan kayıtlı sohbetler sonda korunur). Hareket yoksa null.
 */
export function moveInOrder(
  displayed: ReadonlyArray<string>,
  order: ReadonlyArray<string>,
  conversationId: string,
  direction: -1 | 1
): ReadonlyArray<string> | null {
  const index = displayed.indexOf(conversationId);
  const target = index + direction;
  const other = displayed[target];
  if (index < 0 || other == null) {
    return null;
  }
  const next = [...displayed];
  next[index] = other;
  next[target] = conversationId;
  const shown = new Set(next);
  return [...next, ...order.filter(id => !shown.has(id))].slice(0, MAX_ORDER);
}

export function pushHistory(
  stack: ReadonlyArray<string>,
  conversationId: string
): ReadonlyArray<string> {
  if (stack.at(-1) === conversationId) {
    return stack;
  }
  return [...stack, conversationId].slice(-MAX_HISTORY);
}

/** Şu anki sohbetten farklı en son sohbeti çıkarır. */
export function popHistory(
  stack: ReadonlyArray<string>,
  current: string | undefined
): { target: string | undefined; stack: ReadonlyArray<string> } {
  const rest = [...stack];
  while (rest.length > 0) {
    const target = rest.pop();
    if (target !== current) {
      return { target, stack: rest };
    }
  }
  return { target: undefined, stack: rest };
}

/** Etiketli sohbetlere sol kenarda renk şeridi (birden çok etiket: dilimler). */
export function tagStripeCss(
  tags: ReadonlyArray<ChatTag>,
  map: TagMap
): string {
  const colorOf = new Map(tags.map(t => [t.id, t.color]));
  const rules: Array<string> = [];
  for (const [conversationId, ids] of Object.entries(map)) {
    const colors = ids
      .map(id => colorOf.get(id))
      .filter((c): c is string => c != null && COLOR.test(c));
    if (!isConversationId(conversationId) || colors.length === 0) {
      continue;
    }
    const step = 100 / colors.length;
    const stops = colors
      .map((c, i) => `${c} ${i * step}% ${(i + 1) * step}%`)
      .join(', ');
    rules.push(
      `.module-conversation-list__item--contact-or-conversation[data-id="${conversationId}"]{` +
        `background-image:linear-gradient(to bottom, ${stops});` +
        'background-size:4px 100%;background-repeat:no-repeat;}'
    );
  }
  return rules.join('\n');
}
