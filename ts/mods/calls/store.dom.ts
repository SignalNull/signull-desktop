// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Signal'in Redux'undaki aktif arama durumu ve mute akışı (reduxActions.calling
// .setLocalAudio -> CallingClass.setOutgoingAudio -> RingRTC setOutgoingAudioMuted).
import type { Store } from 'redux';

import type { StateType } from '../../state/reducer.preload.ts';

export type ActiveCallInfo = Readonly<{
  conversationId: string;
  micOn: boolean;
  level: number;
}>;

export async function waitForStore(): Promise<Store<StateType>> {
  // Redux, hesap yüklendikten sonra kurulur; DOMContentLoaded'dan geç gelir.
  while (window.reduxStore == null) {
    // oxlint-disable-next-line no-await-in-loop -- bilinçli bekleme döngüsü
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  const store = window.reduxStore;
  if (
    store.getState().calling == null ||
    typeof window.reduxActions?.calling?.setLocalAudio !== 'function'
  ) {
    throw new Error('reduxStore.calling veya calling.setLocalAudio yok');
  }
  return store;
}

export function getActiveCall(): ActiveCallInfo | undefined {
  const active = window.reduxStore?.getState().calling.activeCallState;
  if (active?.state !== 'Active') {
    return undefined;
  }
  return {
    conversationId: active.conversationId,
    micOn: active.hasLocalAudio,
    level: active.localAudioLevel,
  };
}

export function setMicrophone(enabled: boolean): void {
  const call = getActiveCall();
  if (!call || call.micOn === enabled) {
    return;
  }
  window.reduxActions.calling.setLocalAudio({ enabled });
}
