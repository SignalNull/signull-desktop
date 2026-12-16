// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil
// oxlint-disable signal-desktop/enforce-file-suffix -- Signal ana penceresi, settings.sandbox köprüsü

// appearance.layout ayarını okuma: Signal kancaları (menüler, tepki) render
// anında senkron okur; React tarafı useLayout ile abone olur.
import { useModSetting } from '../../registry.dom.ts';
import { getModSetting } from '../../settings.sandbox.ts';
import { LAYOUT_KEY, parseLayout } from './model.std.ts';
import type { Layout } from './model.std.ts';

let cachedRaw: unknown;
let cached: Layout = parseLayout(null);

export function currentLayout(): Layout {
  const raw = getModSetting<unknown>(LAYOUT_KEY, null);
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cached = parseLayout(raw);
  }
  return cached;
}

export function useLayout(): [Layout, (next: Layout) => Promise<void>] {
  const [raw, save] = useModSetting<unknown>(LAYOUT_KEY, null);
  return [raw === cachedRaw ? cached : parseLayout(raw), save];
}
