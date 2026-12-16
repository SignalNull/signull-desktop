// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil
// oxlint-disable signal-desktop/enforce-file-suffix -- giriş dosyası, adı renderer.sandbox.ts'te sabit

// 'security' grubu: renderer modları + yan panel bölümleri (import ederek kaydet).
// Bkz. ts/mods/AGENTS.md
import type { Mod } from '../runner.std.ts';
import './SecuritySection.dom.tsx';
import { lockScreenMod } from './lockScreen.dom.ts';
import './shield/ShieldSection.dom.tsx';
import { shieldRendererMods } from './shield/watchers.dom.ts';
import { chatProtectionMod, screenShareMod } from './watchers.dom.ts';
import './lock/LockSection.dom.tsx';
import {
  lockWarningMod,
  secureChatsMod,
  trayPrivacyMod,
} from './lock/lockRenderer.dom.ts';

export const securityRendererMods: ReadonlyArray<Mod> = [
  lockScreenMod,
  secureChatsMod,
  trayPrivacyMod,
  lockWarningMod,
  chatProtectionMod,
  screenShareMod,
  ...shieldRendererMods,
];
