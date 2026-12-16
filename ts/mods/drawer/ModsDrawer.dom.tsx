// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil
// oxlint-disable signal-desktop/enforce-file-suffix -- IPC köprüsü (settings.sandbox.ts) bilinçli

// Telegram tarzı yan panel: hesaplar (profiller) + mod ayar bölümleri.
// Signal'in NavTabs'ine tek satırlık kancayla bağlanır (bkz. MOD HOOK).
import { useEffect, useState } from 'react';
import type { CSSProperties, JSX } from 'react';
import { useSelector } from 'react-redux';
import { Dialog } from 'radix-ui';

import { AxoAvatar } from '../../axo/AxoAvatar.dom.tsx';
import { AxoSymbol } from '../../axo/AxoSymbol.dom.tsx';
import { AxoTokens } from '../../axo/AxoTokens.std.ts';
import { CountryFlag } from '../CountryFlag.dom.tsx';
import { SettingsPage } from './SettingsPage.dom.tsx';
import { getMe } from '../../state/selectors/conversations.dom.ts';
import {
  setModSectionCloser,
  setModSectionOpener,
  useModSections,
  useModSetting,
} from '../registry.dom.ts';
import { invokeMod, onMod, sendMod } from '../settings.sandbox.ts';
import {
  CORE_KEY,
  parseProfileBadge,
  parseProfileColor,
  PROFILE_COLORS,
} from '../core/core.std.ts';
import type { ProfileColorId } from '../core/core.std.ts';

type ProfileInfo = Readonly<{
  id: string;
  name: string;
  avatar: string | null;
  unread: number;
  pid: number | null;
  current: boolean;
  color: ProfileColorId | null;
  badge: string | null;
}>;

/** 211: profil rengi CSS değişkeni olarak (renk yoksa Signal görünümü). */
function profileColorStyle(
  color: ProfileColorId | null
): CSSProperties | undefined {
  return color
    ? ({
        '--mods-profile-color': PROFILE_COLORS[color].value,
      } as CSSProperties)
    : undefined;
}

function hashOf(text: string): number {
  let hash = 0;
  for (const char of text) {
    hash = (hash * 31 + (char.codePointAt(0) ?? 0)) % 2147483647;
  }
  return hash;
}

const segmenter = new Intl.Segmenter();

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return (
    parts
      .slice(0, 2)
      .map(
        p => segmenter.segment(p)[Symbol.iterator]().next().value?.segment ?? ''
      )
      .join('')
      .toUpperCase() || '?'
  );
}

function ProfileAvatar({
  name,
  src,
  size,
  ring,
}: {
  name: string;
  src: string | null;
  size: AxoAvatar.Size;
  ring?: boolean;
}): JSX.Element {
  const color = AxoTokens.Avatar.getColorNameByHash(hashOf(name));
  return (
    <AxoAvatar.Root size={size} ring={ring ? 'unread' : null}>
      <AxoAvatar.Content label={null}>
        {src ? (
          <AxoAvatar.Image
            src={src}
            srcWidth={size * 2}
            srcHeight={size * 2}
            blur={false}
            fallbackIcon="person"
            fallbackColor={color}
          />
        ) : (
          <AxoAvatar.Initials initials={initialsOf(name)} color={color} />
        )}
      </AxoAvatar.Content>
    </AxoAvatar.Root>
  );
}

// Avatarı diğer profillerin okuyabileceği data: URL'e çevir (attachment://
// URL'leri sadece bu süreçte çözülebiliyor).
async function toDataUrl(url: string): Promise<string | null> {
  try {
    const blob = await (await fetch(url)).blob();
    if (blob.size > 180 * 1024) {
      return null;
    }
    return await new Promise(resolve => {
      const reader = new FileReader();
      reader.onload = () =>
        resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

function useProfiles(): ReadonlyArray<ProfileInfo> {
  const [profiles, setProfiles] = useState<ReadonlyArray<ProfileInfo>>([]);
  useEffect(() => {
    let alive = true;
    const refresh = async () => {
      const list =
        await invokeMod<ReadonlyArray<ProfileInfo>>('mods:profiles:list');
      if (alive) {
        setProfiles(list);
      }
    };
    void refresh();
    const off = onMod('mods:profiles:changed', refresh);
    return () => {
      alive = false;
      off();
    };
  }, []);
  return profiles;
}

export function ModsNavButton(): JSX.Element {
  const [open, setOpen] = useState(false);
  const [sectionId, setSectionId] = useState<string>();
  const me = useSelector(getMe);
  const [hideProfiles] = useModSetting('studio.hide-profiles', false);
  const [present] = useModSetting('studio.present', false);
  const profiles = useProfiles().map((profile, index) =>
    (hideProfiles || present) && !profile.current
      ? {
          ...profile,
          name: 'Hesap ' + (index + 1),
          avatar: null,
          badge: null,
          color: null,
          unread: 0,
        }
      : profile
  );
  const sections = useModSections();
  const [query, setQuery] = useState('');
  const needle = (open ? query : '').trim().toLocaleLowerCase('tr');
  const categories = [
    'Kişiselleştirme',
    'Sohbet ve iletişim',
    'Araçlar ve sistem',
  ];
  const groups = categories
    .map((title, index) => ({
      title,
      items: sections.filter(section => {
        if (!section.title.toLocaleLowerCase('tr').includes(needle))
          return false;
        if (
          ['theme', 'studio', 'appearance', 'layout', 'core-profile'].includes(
            section.id
          )
        )
          return index === 0;
        if (section.id.startsWith('core-') || section.id === 'devtools')
          return index === 2;
        return index === 1;
      }),
    }))
    .filter(group => group.items.length > 0);

  const myName = me.profileName ?? me.title;
  const [rawColor] = useModSetting<unknown>(CORE_KEY.profileColor, null);
  const [rawBadge] = useModSetting<unknown>(CORE_KEY.profileBadge, null);
  const myColor = parseProfileColor(rawColor);
  const myBadge = parseProfileBadge(rawBadge);

  useEffect(() => {
    setModSectionCloser(() => {
      setOpen(false);
      setSectionId(undefined);
    });
    setModSectionOpener(id => {
      setOpen(false);
      setSectionId(id);
    });
    return () => {
      setModSectionCloser(undefined);
      setModSectionOpener(undefined);
    };
  }, []);

  // Kendi adımızı/avatarımızı diğer profillere duyur.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const avatar = me.avatarUrl ? await toDataUrl(me.avatarUrl) : null;
      if (!cancelled) {
        sendMod('mods:profiles:self', { name: myName, avatar });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [me.avatarUrl, myName]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (
        (event.ctrlKey || event.metaKey) &&
        event.shiftKey &&
        event.code === 'KeyH'
      ) {
        event.preventDefault();
        setQuery('');
        setOpen(value => !value);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const otherUnread = profiles
    .filter(p => !p.current)
    .reduce((sum, p) => sum + p.unread, 0);

  return (
    <>
      <button
        type="button"
        className="NavTabs__Item ModsDrawer__NavButton"
        aria-label={
          myBadge ? `Hesaplar ve modlar (${myBadge})` : 'Hesaplar ve modlar'
        }
        data-mods-profile-color={myColor ?? undefined}
        style={profileColorStyle(myColor)}
        onClick={() => {
          setQuery('');
          setOpen(true);
        }}
      >
        <span className="NavTabs__ItemButton">
          <span className="NavTabs__ItemContent">
            <ProfileAvatar name={myName} src={me.avatarUrl ?? null} size={28} />
            {myBadge && (
              <span className="ModsDrawer__ProfileBadge" aria-hidden>
                {myBadge}
              </span>
            )}
            {otherUnread > 0 && (
              <span className="ModsDrawer__NavBadge">
                {otherUnread > 99 ? '99+' : otherUnread}
              </span>
            )}
          </span>
        </span>
      </button>

      <Dialog.Root open={open} onOpenChange={setOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="ModsDrawer__Overlay" />
          <Dialog.Content className="ModsDrawer" aria-describedby={undefined}>
            <Dialog.Title className="ModsDrawer__SrOnly">
              Hesaplar ve modlar
            </Dialog.Title>
            <header
              className="ModsDrawer__Header"
              style={profileColorStyle(myColor)}
              data-mods-profile-color={myColor ?? undefined}
            >
              <Dialog.Close
                className="ModsDrawer__Close"
                aria-label="Menüyü kapat"
              >
                <AxoSymbol.Icon size={20} symbol="x" label={null} />
              </Dialog.Close>
              <ProfileAvatar
                name={myName}
                src={me.avatarUrl ?? null}
                size={64}
              />
              <div className="ModsDrawer__HeaderName">
                {myName}
                {myBadge && (
                  <span className="ModsDrawer__ProfileBadge ModsDrawer__ProfileBadge--inline">
                    {myBadge}
                  </span>
                )}
              </div>
              {me.e164 && (
                <div className="ModsDrawer__HeaderSub">
                  <CountryFlag number={me.e164} />
                  {me.e164}
                </div>
              )}
            </header>

            <label className="ModsDrawer__Search">
              <AxoSymbol.Icon symbol="search" size={18} label={null} />
              <input
                type="search"
                aria-label="Mod ara"
                placeholder="Mod ara"
                value={query}
                onChange={event => setQuery(event.target.value)}
              />
            </label>
            <div className="ModsDrawer__Scroll" key={needle}>
              <ul
                className="ModsDrawer__List"
                aria-label="Hesaplar"
                hidden={Boolean(needle)}
              >
                {profiles.map(profile => (
                  <li key={profile.id}>
                    <button
                      type="button"
                      className="ModsDrawer__Row"
                      style={profileColorStyle(profile.color)}
                      data-mods-profile-color={profile.color ?? undefined}
                      aria-current={profile.current ? 'true' : undefined}
                      onClick={() => {
                        if (!profile.current) {
                          void invokeMod('mods:profiles:open', profile.id);
                        }
                        setOpen(false);
                      }}
                    >
                      <ProfileAvatar
                        name={profile.name}
                        src={profile.avatar}
                        size={36}
                        ring={profile.current}
                      />
                      <span className="ModsDrawer__RowLabel">
                        {profile.name}
                        {(!hideProfiles || profile.current) &&
                          (profile.id !== 'default' || profile.badge) && (
                            <span className="ModsDrawer__RowSub">
                              {[
                                profile.badge,
                                profile.id !== 'default' && profile.id,
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </span>
                          )}
                      </span>
                      {profile.current && (
                        <AxoSymbol.Icon
                          size={18}
                          symbol="check"
                          label="Etkin hesap"
                        />
                      )}
                      {!profile.current && profile.unread > 0 && (
                        <span className="ModsDrawer__Badge">
                          {profile.unread}
                        </span>
                      )}
                    </button>
                  </li>
                ))}
                <li>
                  <button
                    className="ModsDrawer__Row"
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      setSectionId('add-account');
                    }}
                  >
                    <span className="ModsDrawer__RowIcon ModsDrawer__RowIcon--accent">
                      <AxoSymbol.Icon size={20} symbol="plus" label={null} />
                    </span>
                    <span className="ModsDrawer__RowLabel">Hesap Ekle</span>
                  </button>
                </li>
              </ul>

              {groups.length === 0 && (
                <p role="status" className="ModsDrawer__Empty">
                  Eşleşen mod bulunamadı.
                </p>
              )}
              {groups.map(group => (
                <section key={group.title}>
                  <h3 className="ModsDrawer__Category">{group.title}</h3>
                  <ul className="ModsDrawer__List" aria-label={group.title}>
                    {group.items.map(section => (
                      <li key={section.id}>
                        <button
                          type="button"
                          className="ModsDrawer__Row"
                          onClick={() => {
                            // Panel kapanmazsa karartması bölüm penceresinin tıklamalarını yutar.
                            setOpen(false);
                            setSectionId(section.id);
                          }}
                        >
                          <span className="ModsDrawer__RowIcon">
                            <AxoSymbol.Icon
                              size={20}
                              symbol={section.icon}
                              label={null}
                            />
                          </span>
                          <span className="ModsDrawer__RowLabel">
                            {section.title}
                          </span>
                          <AxoSymbol.Icon
                            size={16}
                            symbol="chevron-[end]"
                            label={null}
                          />
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      <SettingsPage
        key={sectionId ? 1 : 0}
        id={sectionId}
        groups={groups}
        onSelect={setSectionId}
        onClose={() => setSectionId(undefined)}
      />
    </>
  );
}
