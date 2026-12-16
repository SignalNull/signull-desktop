// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Yan panel bölümü: "Güvenlik ve depolama".
import { useState } from 'react';
import type { JSX } from 'react';
import { useSelector } from 'react-redux';

import { AxoSwitch } from '../../axo/AxoSwitch.dom.tsx';
import { getSelectedConversationId } from '../../state/selectors/nav.std.ts';
import { registerModSection, useModSetting } from '../registry.dom.ts';
import { LockPanel } from './LockPanel.dom.tsx';
import { NetworkPanel, StoragePanel } from './StoragePanels.dom.tsx';
import {
  PROTECTED_CHATS_KEY,
  SCREENSHARE_MODE_KEY,
  SCREENSHARE_NAME_KEY,
  parseProtectedChats,
  toggleProtectedChat,
} from './types.std.ts';
import type { ScreenShareMode } from './types.std.ts';

function ChatProtectionPanel(): JSX.Element {
  const selectedId = useSelector(getSelectedConversationId);
  const [raw, setRaw] = useModSetting<unknown>(PROTECTED_CHATS_KEY, []);
  const list = parseProtectedChats(raw);
  const title =
    selectedId == null
      ? undefined
      : window.ConversationController.get(selectedId)?.getTitle();

  return (
    <div className="ModsSection">
      <h3 className="ModsSecurity__Heading">Sohbet bazlı ekran koruması</h3>
      <div className="ModsSecurity__SwitchRow">
        <span id="ModsSecurity__ProtectLabel">
          {title == null
            ? 'Önce bir sohbet aç'
            : `Ekran görüntüsünü engelle: ${title}`}
        </span>
        <AxoSwitch.Root
          labelledby="ModsSecurity__ProtectLabel"
          disabled={selectedId == null}
          checked={selectedId != null && list.includes(selectedId)}
          onCheckedChange={on => {
            if (selectedId != null) {
              void setRaw(toggleProtectedChat(list, selectedId, on));
            }
          }}
        />
      </div>
      <p className="ModsDrawer__Hint">
        Bu sohbet açıkken pencere ekran görüntüsü ve kayıtta siyah görünür
        (Windows ve macOS). Korunan sohbet sayısı: {list.length}. Signal
        ayarlarındaki genel “Ekran güvenliği” açıksa tüm sohbetler zaten
        korunur.
      </p>
    </div>
  );
}

function ScreenSharePanel(): JSX.Element {
  const [mode, setMode] = useModSetting<ScreenShareMode>(
    SCREENSHARE_MODE_KEY,
    'off'
  );
  const [savedName, setSavedName] = useModSetting<string>(
    SCREENSHARE_NAME_KEY,
    ''
  );
  const [name, setName] = useState(savedName);

  return (
    <div className="ModsSection">
      <h3 className="ModsSecurity__Heading">Ekran paylaşımı</h3>
      <label className="ModsSection__Label" htmlFor="ModsSecurity__ShareMode">
        Varsayılan kaynak
      </label>
      <select
        id="ModsSecurity__ShareMode"
        className="ModsDrawer__Input"
        value={mode}
        onChange={e => setMode(e.target.value as ScreenShareMode)}
      >
        <option value="off">Her seferinde sor (Signal varsayılanı)</option>
        <option value="screen">Tüm ekran</option>
        <option value="name">Adı şunu içeren pencere</option>
      </select>
      {mode === 'name' && (
        <>
          <label
            className="ModsSection__Label"
            htmlFor="ModsSecurity__ShareName"
          >
            Pencere adı
          </label>
          <input
            id="ModsSecurity__ShareName"
            className="ModsDrawer__Input"
            maxLength={100}
            value={name}
            onChange={e => setName(e.target.value)}
            onBlur={() => setSavedName(name.trim())}
          />
        </>
      )}
      <p className="ModsDrawer__Hint">
        Eşleşen kaynak yoksa seçim penceresi her zamanki gibi açılır.
      </p>
    </div>
  );
}

function SecuritySection(): JSX.Element {
  return (
    <div className="ModsSecurity">
      <LockPanel />
      <ChatProtectionPanel />
      <ScreenSharePanel />
      <NetworkPanel />
      <StoragePanel />
    </div>
  );
}

registerModSection({
  id: 'security',
  title: 'Güvenlik ve depolama',
  icon: 'lock',
  order: 700,
  render: () => <SecuritySection />,
});
