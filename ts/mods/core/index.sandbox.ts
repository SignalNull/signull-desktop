// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Çekirdek renderer tarafı: sağlık raporunu main'e iletir, sürüm değiştiyse
// (235) sağlık bölümünü bir kez açar. Bölümler: CoreSections.dom.tsx.
import { openModSection } from '../registry.dom.ts';
import type { ModResult } from '../runner.std.ts';
import { invokeMod, sendMod } from '../settings.sandbox.ts';
import { HEALTH_SECTION_ID } from './core.std.ts';
import type { ModHealth } from './core.std.ts';
import './CoreSections.dom.tsx';

export async function reportRendererResults(
  results: ReadonlyArray<ModResult>
): Promise<void> {
  sendMod('mods:core:renderer-results', results);
  const health = await invokeMod<ModHealth>('mods:core:health');
  if (health.showUpgradeReport) {
    openModSection(HEALTH_SECTION_ID);
  }
}
