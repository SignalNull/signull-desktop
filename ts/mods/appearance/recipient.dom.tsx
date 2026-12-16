// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- bağımsız mod
import type { StateType } from '../../state/reducer.preload.ts';
import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useSelector } from 'react-redux';
import {
  getAllConversations,
  getMe,
  getConversationSelector,
} from '../../state/selectors/conversations.dom.ts';
import { useSharedGroupNamesOnMount } from '../../util/sharedGroupNames.dom.ts';
import { useModSetting } from '../registry.dom.ts';
import { isSimilarName } from './alias.std.ts';

function Groups({ id }: { id: string }): ReactNode {
  const names = useSharedGroupNamesOnMount(id);
  return (
    <small>Ortak gruplar · {names.slice(0, 3).join(', ') || 'Bilgi yok'}</small>
  );
}
export type RecipientCheck = { blocked: boolean; banner: ReactNode };
export function useRecipient(id: string): RecipientCheck {
  return useRecipients(useMemo(() => [id], [id]));
}
// Mesaj kutusu, iletme diyaloğu ve hikâye yanıtı aynı denetimi kullanır.
export function useRecipients(ids: ReadonlyArray<string>): RecipientCheck {
  const [enabled] = useModSetting('studio.recipient', false);
  const [identity] = useModSetting('studio.identity', false);
  const [manual] = useModSetting('studio.present', false);
  const [auto] = useModSetting('studio.auto-present', false);
  const sharing = useSelector((state: StateType) => {
    const call = state.calling.activeCallState;
    return call?.state === 'Active' && call.presentingSource != null;
  });
  const present = manual || (auto && sharing);
  const [approved, approve] = useState('');
  const me = useSelector(getMe);
  const select = useSelector(getConversationSelector);
  const all = useSelector(getAllConversations);
  const matches = useMemo(() => {
    if (!enabled) return [];
    return ids
      .map(id => select(id))
      .filter(
        target =>
          target != null &&
          all.some(
            other =>
              other.id !== target.id &&
              !other.isMe &&
              isSimilarName(target.title, other.title)
          )
      );
  }, [enabled, ids, select, all]);
  const stamp = JSON.stringify(
    matches.map(target => [target.id, target.title, target.avatarUrl])
  );
  const blocked = matches.length > 0 && approved !== stamp;
  const single = matches.length === 1 ? matches[0] : undefined;
  return {
    blocked,
    banner:
      blocked || identity ? (
        <div className="StudioRecipient" role="status">
          {!present && blocked && single?.avatarUrl && (
            <img width={40} height={40} alt="" src={single.avatarUrl} />
          )}
          <div>
            {identity && (
              <strong>
                Gönderen ·{' '}
                {present ? 'Geçerli hesap' : (me.profileName ?? me.title)}
              </strong>
            )}
            {blocked && (
              <>
                <span>
                  Benzer ad var ·{' '}
                  {present
                    ? 'Sunum modunda alıcı gizli'
                    : matches.map(target => target.title).join(', ')}
                </span>
                {!present && single && single.type !== 'group' && (
                  <Groups key={single.id} id={single.id} />
                )}
              </>
            )}
          </div>
          {blocked && (
            <button
              disabled={present}
              type="button"
              onClick={() => approve(stamp)}
            >
              Alıcıyı doğrula
            </button>
          )}
        </div>
      ) : null,
  };
}
