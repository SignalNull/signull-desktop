// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// 147: arama geçmişi istatistikleri. Girdi Signal'in kendi call history
// kayıtları (Redux callHistory.callHistoryByCallId); hesap tamamen yereldir.
import { CallDirection, CallType } from '../../types/CallDisposition.std.ts';
import type { CallHistoryDetails } from '../../types/CallDisposition.std.ts';

type HistoryItem = Pick<
  CallHistoryDetails,
  'peerId' | 'mode' | 'type' | 'direction' | 'status' | 'timestamp'
> &
  Partial<Pick<CallHistoryDetails, 'endedTimestamp'>>;

export type PeerStats = Readonly<{
  peerId: string;
  total: number;
  missed: number;
  durationMs: number;
}>;

export type CallStats = Readonly<{
  total: number;
  audio: number;
  video: number;
  group: number;
  incoming: number;
  outgoing: number;
  /** Gelen aramalardan cevapsız kalanlar. */
  missed: number;
  /** missed / gelen arama; gelen yoksa 0. */
  missedRate: number;
  /** Sadece bitiş zamanı bilinen aramaların toplamı (bkz. knownDurationCount). */
  durationMs: number;
  knownDurationCount: number;
  perPeer: ReadonlyArray<PeerStats>;
}>;

// Silinmiş ve "devam ediyor" kayıtları sayılmaz.
const IGNORED = new Set<string>([
  'Deleted',
  'Pending',
  'Ringing',
  'OutgoingRing',
]);
const MISSED = new Set<string>(['Missed', 'MissedNotificationProfile']);

export function computeCallStats(items: ReadonlyArray<HistoryItem>): CallStats {
  let audio = 0;
  let video = 0;
  let group = 0;
  let incoming = 0;
  let outgoing = 0;
  let missed = 0;
  let durationMs = 0;
  let knownDurationCount = 0;
  const peers = new Map<
    string,
    { total: number; missed: number; ms: number }
  >();

  let total = 0;
  for (const item of items) {
    if (IGNORED.has(item.status)) {
      continue;
    }
    total += 1;
    if (item.type === CallType.Audio) {
      audio += 1;
    } else if (item.type === CallType.Video) {
      video += 1;
    } else {
      group += 1;
    }
    const isMissed =
      item.direction === CallDirection.Incoming && MISSED.has(item.status);
    if (item.direction === CallDirection.Incoming) {
      incoming += 1;
    } else if (item.direction === CallDirection.Outgoing) {
      outgoing += 1;
    }
    if (isMissed) {
      missed += 1;
    }
    // Signal bitiş zamanını sadece yedekten gelen kayıtlarda tutuyor.
    const ms =
      item.endedTimestamp != null && item.endedTimestamp > item.timestamp
        ? item.endedTimestamp - item.timestamp
        : 0;
    if (ms > 0) {
      durationMs += ms;
      knownDurationCount += 1;
    }
    const peer = peers.get(item.peerId) ?? { total: 0, missed: 0, ms: 0 };
    peer.total += 1;
    peer.missed += isMissed ? 1 : 0;
    peer.ms += ms;
    peers.set(item.peerId, peer);
  }

  const perPeer = [...peers.entries()]
    .map(([peerId, p]) => ({
      peerId,
      total: p.total,
      missed: p.missed,
      durationMs: p.ms,
    }))
    .sort((a, b) => b.total - a.total || b.durationMs - a.durationMs);

  return {
    total,
    audio,
    video,
    group,
    incoming,
    outgoing,
    missed,
    missedRate: incoming === 0 ? 0 : missed / incoming,
    durationMs,
    knownDurationCount,
    perPeer,
  };
}

export function formatDuration(ms: number): string {
  const totalMinutes = Math.floor(ms / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours > 0) {
    return `${hours} sa ${minutes} dk`;
  }
  if (totalMinutes > 0) {
    return `${minutes} dk`;
  }
  return `${Math.floor(ms / 1000)} sn`;
}

export function formatPercent(ratio: number): string {
  return `%${Math.round(ratio * 100)}`;
}
