// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Yan panel "Gruplar" bölümü: takma adlar (159), üye arama/sıralama (160),
// en aktif üyeler (161), kişi bazlı mesaj listesi (162), sistem mesajı
// süzgeci (169) ve üyeyi VIP yapma (99, notifications ayarını kullanır).
import { useId, useMemo, useState, useSyncExternalStore } from 'react';
import type { JSX } from 'react';

import type { ClientReadableInterface } from '../../sql/Interface.std.ts';
import { getSelectedConversationId } from '../../state/selectors/nav.std.ts';
import { isMe as isMeConversation } from '../../util/whatTypeOfConversation.dom.ts';
import {
  SETTING_VIP,
  parseVipList,
  toggleVip,
} from '../notifications/logic.std.ts';
import {
  closeModSection,
  registerModSection,
  useModSetting,
} from '../registry.dom.ts';
import {
  ACTIVITY_DAYS,
  DEFAULT_ALIAS_MODE,
  SETTING_ALIAS_MODE,
  SETTING_ALIASES,
  SETTING_HIDDEN_SYSTEM,
  SYSTEM_CATEGORIES,
  filterAndSortMembers,
  parseAliases,
  setAlias,
} from './logic.std.ts';
import type { MemberRow, MemberSort } from './logic.std.ts';
import { MAX_MEMBER_MESSAGES } from './query.std.ts';
import type { GroupActivityRow, MemberMessageRow } from './query.std.ts';

const NO_LIST: ReadonlyArray<string> = [];
const NO_ALIASES = {};
const PREVIEW_LENGTH = 160;

/** Client.dom.ts açılışta window.IPC'ye dokunur; tembel yükle (search ile aynı). */
async function withDataReader<T>(
  fn: (reader: ClientReadableInterface) => Promise<T>
): Promise<T> {
  const { DataReader } = await import('../../sql/Client.dom.ts');
  return fn(DataReader);
}

function useSelectedGroup() {
  return useSyncExternalStore(window.reduxStore.subscribe, () => {
    const state = window.reduxStore.getState();
    const id = getSelectedConversationId(state);
    const conversation = id
      ? state.conversations.conversationLookup[id]
      : undefined;
    return conversation?.type === 'group' ? conversation : undefined;
  });
}

function titleOfServiceId(serviceId: string | null): string {
  if (serviceId === 'me') {
    return 'Sen';
  }
  return (
    (serviceId && window.ConversationController.get(serviceId)?.getTitle()) ||
    'Bilinmeyen'
  );
}

function SystemFilter(): JSX.Element {
  const [raw, setHidden] = useModSetting<unknown>(
    SETTING_HIDDEN_SYSTEM,
    NO_LIST
  );
  const hidden = Array.isArray(raw) ? (raw as ReadonlyArray<string>) : NO_LIST;
  return (
    <fieldset className="ModsGroups__Fieldset">
      <legend className="ModsSection__Label">
        Gruplarda gizlenecek sistem mesajları
      </legend>
      {SYSTEM_CATEGORIES.map(category => (
        <label key={category.id} className="ModsGroups__Check">
          <input
            type="checkbox"
            checked={hidden.includes(category.id)}
            onChange={e =>
              setHidden(
                e.target.checked
                  ? [...hidden.filter(h => h !== category.id), category.id]
                  : hidden.filter(h => h !== category.id)
              )
            }
          />
          {category.label}
        </label>
      ))}
    </fieldset>
  );
}

type GroupConversation = NonNullable<ReturnType<typeof useSelectedGroup>>;

function GroupTools({ group }: { group: GroupConversation }): JSX.Element {
  const id = useId();
  const [aliasesRaw, setAliases] = useModSetting<unknown>(
    SETTING_ALIASES,
    NO_ALIASES
  );
  const aliases = useMemo(() => parseAliases(aliasesRaw), [aliasesRaw]);
  const [vipRaw, setVip] = useModSetting<unknown>(SETTING_VIP, NO_LIST);
  const vip = useMemo(() => parseVipList(vipRaw), [vipRaw]);

  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<MemberSort>('name');
  const [days, setDays] = useState<number>(30);
  const [activity, setActivity] = useState<ReadonlyArray<GroupActivityRow>>();
  const [person, setPerson] = useState<{
    title: string;
    rows: ReadonlyArray<MemberMessageRow>;
  }>();
  const [error, setError] = useState<string>();

  const groupAliases = aliases[group.id];
  const members = useMemo((): ReadonlyArray<
    MemberRow & { serviceId: string; isMe: boolean }
  > => {
    const admins = new Set(
      (group.memberships ?? []).filter(m => m.isAdmin).map(m => m.aci)
    );
    return (group.membersV2 ?? []).flatMap(member => {
      const model = window.ConversationController.get(member.aci);
      if (!model) {
        return [];
      }
      const isMe = isMeConversation(model.attributes);
      return [
        {
          id: model.id,
          serviceId: member.aci,
          isMe,
          title: isMe ? 'Sen' : model.getTitle(),
          alias: groupAliases?.[model.id],
          isAdmin: admins.has(member.aci),
          joinedAtVersion: member.joinedAtVersion,
        },
      ];
    });
  }, [group.memberships, group.membersV2, groupAliases]);

  const visible = filterAndSortMembers(members, query, sort);

  const run = async (fn: () => Promise<void>) => {
    setError(undefined);
    try {
      await fn();
    } catch {
      setError('Sorgu başarısız oldu');
    }
  };

  const showActivity = () =>
    run(async () => {
      const rows = await withDataReader(reader =>
        reader.modsGroupActivity({
          conversationId: group.id,
          sinceMs: Date.now() - days * 24 * 60 * 60 * 1000,
          limit: 20,
        })
      );
      setActivity(rows);
    });

  const showMessagesOf = (member: (typeof members)[number]) =>
    run(async () => {
      const rows = await withDataReader(reader =>
        reader.modsGroupMemberMessages({
          conversationId: group.id,
          author: member.isMe
            ? { kind: 'me' }
            : { kind: 'serviceId', serviceId: member.serviceId },
          limit: MAX_MEMBER_MESSAGES,
        })
      );
      setPerson({ title: member.title, rows });
    });

  const goTo = (messageId: string) => {
    closeModSection();
    window.reduxActions.conversations.showConversation({
      conversationId: group.id,
      messageId,
    });
  };

  return (
    <>
      <span className="ModsSection__Label">
        {group.title}: {members.length} üye
      </span>
      <div className="ModsDrawer__AddFormRow">
        <input
          className="ModsDrawer__Input"
          aria-label="Üye ara"
          placeholder="Üye ara (ad veya takma ad)"
          value={query}
          maxLength={100}
          onChange={e => setQuery(e.target.value)}
        />
        <select
          className="ModsDrawer__Input"
          aria-label="Sırala"
          value={sort}
          onChange={e => setSort(e.target.value as MemberSort)}
        >
          <option value="name">Ada göre</option>
          <option value="role">Role göre</option>
          <option value="joined">Katılım sırasına göre</option>
        </select>
      </div>

      <ul className="ModsGroups__Members" aria-label="Grup üyeleri">
        {visible.map(m => {
          return (
            <li key={m.id} className="ModsGroups__Member">
              <span className="ModsGroups__MemberName">
                {m.title}
                {m.isAdmin && (
                  <span className="ModsGroups__Badge">yönetici</span>
                )}
              </span>
              {!m.isMe && (
                <input
                  key={m.alias ?? ''}
                  className="ModsDrawer__Input"
                  aria-label={`${m.title} için takma ad`}
                  placeholder="Takma ad (sadece sende)"
                  defaultValue={m.alias ?? ''}
                  maxLength={40}
                  onBlur={e =>
                    e.target.value !== (m.alias ?? '') &&
                    setAliases(
                      setAlias(aliases, group.id, m.id, e.target.value)
                    )
                  }
                  onKeyDown={e => {
                    if (e.key === 'Enter') {
                      e.currentTarget.blur();
                    }
                  }}
                />
              )}
              <div className="ModsGroups__MemberActions">
                <button
                  type="button"
                  className="ModsDrawer__Button ModsDrawer__Button--secondary"
                  aria-label={`${m.title}: mesajları`}
                  onClick={() => showMessagesOf(m)}
                >
                  Mesajları
                </button>
                {!m.isMe && (
                  <>
                    <button
                      type="button"
                      className="ModsDrawer__Button ModsDrawer__Button--secondary"
                      aria-label={`${m.title}: Signal takma adı`}
                      onClick={() => {
                        closeModSection();
                        window.reduxActions.globalModals.toggleEditNicknameAndNoteModal(
                          { conversationId: m.id }
                        );
                      }}
                    >
                      Signal takma adı
                    </button>
                    <label className="ModsGroups__Check">
                      <input
                        type="checkbox"
                        checked={vip.includes(m.id)}
                        onChange={e =>
                          setVip(toggleVip(vip, m.id, e.target.checked))
                        }
                      />
                      VIP
                    </label>
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      <label className="ModsSection__Label" htmlFor={`${id}-days`}>
        En aktif üyeler (bu cihazdaki mesajlar)
      </label>
      <div className="ModsDrawer__AddFormRow">
        <select
          id={`${id}-days`}
          className="ModsDrawer__Input"
          value={days}
          onChange={e => setDays(Number(e.target.value))}
        >
          {ACTIVITY_DAYS.map(n => (
            <option key={n} value={n}>
              Son {n} gün
            </option>
          ))}
        </select>
        <button
          type="button"
          className="ModsDrawer__Button"
          onClick={showActivity}
        >
          Hesapla
        </button>
      </div>
      {activity && (
        <ol className="ModsGroups__Activity" aria-label="En aktif üyeler">
          {activity.length === 0 && <li>Bu aralıkta mesaj yok.</li>}
          {activity.map(row => (
            <li key={row.author ?? 'unknown'}>
              {titleOfServiceId(row.author)}: {row.count} mesaj
            </li>
          ))}
        </ol>
      )}

      {error && <p className="ModsDrawer__Error">{error}</p>}

      {person && (
        <>
          <span className="ModsSection__Label">
            {person.title}: son {person.rows.length} mesaj
          </span>
          <ul className="ModsGroups__Messages" aria-label="Kişinin mesajları">
            {person.rows.length === 0 && <li>Mesaj yok.</li>}
            {person.rows.map(row => (
              <li key={row.id}>
                <button
                  type="button"
                  className="ModsGroups__MessageButton"
                  onClick={() => goTo(row.id)}
                >
                  <span className="ModsDrawer__Hint">
                    {row.sentAt
                      ? new Date(row.sentAt).toLocaleString('tr-TR')
                      : ''}
                  </span>
                  <span>
                    {row.body
                      ? row.body.slice(0, PREVIEW_LENGTH)
                      : '(metin yok)'}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

function GroupsSection(): JSX.Element {
  const id = useId();
  const group = useSelectedGroup();
  const [mode, setMode] = useModSetting<string>(
    SETTING_ALIAS_MODE,
    DEFAULT_ALIAS_MODE
  );
  return (
    <div className="ModsSection">
      <SystemFilter />

      <label className="ModsSection__Label" htmlFor={`${id}-mode`}>
        Takma ad gösterimi
      </label>
      <select
        id={`${id}-mode`}
        className="ModsDrawer__Input"
        value={mode}
        onChange={e => setMode(e.target.value)}
      >
        <option value="beside">Gönderen adının yanında</option>
        <option value="replace">Gönderen adının yerine</option>
      </select>
      <p className="ModsDrawer__Hint">
        Takma adlar sadece bu cihazda ve sadece o grupta görünür. Kişinin her
        yerde görünen, cihazlarınla eşitlenen adı için Signal takma adını
        kullan.
      </p>

      {group ? (
        <GroupTools key={group.id} group={group} />
      ) : (
        <p className="ModsDrawer__Hint">
          Üye listesi, istatistik ve kişi filtresi için bir grup sohbeti aç.
        </p>
      )}
    </div>
  );
}

registerModSection({
  id: 'groups',
  title: 'Gruplar',
  icon: 'group',
  order: 470,
  render: () => <GroupsSection />,
});
