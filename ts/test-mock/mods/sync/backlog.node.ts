// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil
// oxlint-disable no-await-in-loop -- zarflar bilerek sırayla şifrelenir

// Kapalı uygulamaya karışık bir backlog kuyruklar (benchmark ve mock testi
// ortak kullanır). Her 10 zarftan: 4 gelen metin, 1 senkron gönderilen,
// 1 grup mesajı, 1 tepki, 1 okundu senkronu, 1 teslim + 1 okundu bilgisi.
import {
  EMPTY_DATA_MESSAGE,
  type Group,
  type PrimaryDevice,
  type Proto,
  ReceiptType,
} from '@signalapp/mock-server';

import type { Bootstrap } from '../../bootstrap.node.ts';
import { createGroup } from '../../helpers.node.ts';

export type ExpectedIncoming = Readonly<{
  index: number;
  timestamp: number;
  body: string;
  senderAci: string;
  reacted: boolean;
  readSynced: boolean;
}>;

export type ExpectedOutgoing = Readonly<{
  index: number;
  timestamp: number;
  body: string;
  destinationAci: string;
  delivered: boolean;
  read: boolean;
}>;

export type Backlog = Readonly<{
  envelopes: ReadonlyArray<Buffer<ArrayBuffer>>;
  incoming: ReadonlyArray<ExpectedIncoming>;
  outgoing: ReadonlyArray<ExpectedOutgoing>;
  group: ReadonlyArray<ExpectedIncoming>;
}>;

type EncryptContent = (
  target: unknown,
  content: Proto.Content.Params,
  options: Readonly<{ timestamp: number; sealed?: boolean }>
) => Promise<Buffer<ArrayBuffer>>;

// mock-server'da public bir "ham içerik şifrele" yok; sendRaw hemen gönderir
// ve sırayı garanti etmez. Tepki zarfını sırayla üretmek için iç yöntem.
function encryptRaw(
  from: PrimaryDevice,
  target: unknown,
  content: Proto.Content.Params,
  timestamp: number
): Promise<Buffer<ArrayBuffer>> {
  const fn = (from as unknown as { encryptContent: EncryptContent })
    .encryptContent;
  return fn.call(from, target, content, { timestamp, sealed: true });
}

function pick<T>(list: ReadonlyArray<T>, i: number): T {
  const item = list[i % list.length];
  if (item === undefined) {
    throw new Error('backlog: boş liste');
  }
  return item;
}

/** Bağlamadan önce çağır: grup depolama durumuna girsin. */
export async function prepareBacklogGroup(
  bootstrap: Bootstrap
): Promise<Group> {
  const { phone, contacts } = bootstrap;
  return createGroup(phone, contacts.slice(0, 3), 'Backlog Grubu');
}

export async function buildBacklog(
  bootstrap: Bootstrap,
  group: Group,
  count: number
): Promise<Backlog> {
  const { phone, contacts, desktop } = bootstrap;
  const envelopes = new Array<Buffer<ArrayBuffer>>();
  const incoming = new Array<ExpectedIncoming>();
  const outgoing = new Array<ExpectedOutgoing>();
  const groupMessages = new Array<ExpectedIncoming>();
  const groupMembers = contacts.slice(0, 3);

  let lastIncoming: { sender: PrimaryDevice; timestamp: number } | undefined;
  let lastOutgoing: { to: PrimaryDevice; timestamp: number } | undefined;
  const reactedTimestamps = new Set<number>();
  const readSyncedTimestamps = new Set<number>();
  const deliveredTimestamps = new Set<number>();
  const readTimestamps = new Set<number>();

  // Sırayla şifrele: oturum (ratchet) durumu ve kuyruk sırası deterministik.
  for (let i = 0; envelopes.length < count; i += 1) {
    const slot = i % 10;
    const contact = pick(contacts, i);
    const timestamp = bootstrap.getTimestamp();

    if (slot <= 3) {
      const body = `Backlog gelen ${i}`;
      envelopes.push(
        await contact.encryptText(desktop, body, { timestamp, sealed: true })
      );
      incoming.push({
        index: envelopes.length - 1,
        timestamp,
        body,
        senderAci: contact.device.aci,
        reacted: false,
        readSynced: false,
      });
      lastIncoming = { sender: contact, timestamp };
    } else if (slot === 4) {
      const body = `Backlog giden ${i}`;
      envelopes.push(
        await phone.encryptSyncSent(desktop, body, {
          timestamp,
          destinationServiceId: contact.device.aci,
        })
      );
      outgoing.push({
        index: envelopes.length - 1,
        timestamp,
        body,
        destinationAci: contact.device.aci,
        delivered: false,
        read: false,
      });
      lastOutgoing = { to: contact, timestamp };
    } else if (slot === 5) {
      const member = pick(groupMembers, i);
      const body = `Backlog grup ${i}`;
      envelopes.push(
        await member.encryptText(desktop, body, {
          timestamp,
          sealed: true,
          group,
        })
      );
      groupMessages.push({
        index: envelopes.length - 1,
        timestamp,
        body,
        senderAci: member.device.aci,
        reacted: false,
        readSynced: false,
      });
    } else if (slot === 6 && lastIncoming) {
      const target = lastIncoming;
      envelopes.push(
        await encryptRaw(
          target.sender,
          desktop,
          {
            content: {
              dataMessage: {
                ...EMPTY_DATA_MESSAGE,
                timestamp: BigInt(timestamp),
                reaction: {
                  emoji: '👍',
                  targetAuthorAciBinary: target.sender.device.aciRawUuid,
                  targetSentTimestamp: BigInt(target.timestamp),
                  remove: null,
                  targetAuthorAci: null,
                },
              },
            },
            pniSignatureMessage: null,
            senderKeyDistributionMessage: null,
          },
          timestamp
        )
      );
      reactedTimestamps.add(target.timestamp);
    } else if (slot === 7 && lastIncoming) {
      envelopes.push(
        await phone.encryptSyncRead(desktop, {
          timestamp,
          messages: [
            {
              senderAci: lastIncoming.sender.device.aci,
              timestamp: lastIncoming.timestamp,
            },
          ],
        })
      );
      readSyncedTimestamps.add(lastIncoming.timestamp);
    } else if ((slot === 8 || slot === 9) && lastOutgoing) {
      const type = slot === 8 ? ReceiptType.Delivery : ReceiptType.Read;
      envelopes.push(
        await lastOutgoing.to.encryptReceipt(desktop, {
          timestamp,
          messageTimestamps: [lastOutgoing.timestamp],
          type,
        })
      );
      (slot === 8 ? deliveredTimestamps : readTimestamps).add(
        lastOutgoing.timestamp
      );
    }
  }

  return {
    envelopes,
    incoming: incoming.map(m => ({
      ...m,
      reacted: reactedTimestamps.has(m.timestamp),
      readSynced: readSyncedTimestamps.has(m.timestamp),
    })),
    outgoing: outgoing.map(m => ({
      ...m,
      delivered: deliveredTimestamps.has(m.timestamp),
      read: readTimestamps.has(m.timestamp),
    })),
    group: groupMessages,
  };
}

/**
 * Bağla, gelen kutusu tamamen açılana kadar bekle, kapat. (linkAndClose
 * uygulamayı "kişiler senkronize ediliyor" ekranında kapatır; o zaman
 * backlog kurulum ekranında işlenir, bir hafta kapalı kalmış gerçek
 * kurulumu temsil etmez.)
 */
export async function linkAndSettle(bootstrap: Bootstrap): Promise<void> {
  const app = await bootstrap.link();
  const page = await app.getWindow();
  await page
    .locator('#LeftPane [data-testid]')
    .first()
    .waitFor({ timeout: 60_000 });
  await app.close();
}

/** Uygulama kapalıyken çağır: sunucu zarfları sırayla bekletir. */
export function queueBacklog(
  bootstrap: Bootstrap,
  backlog: Backlog
): Promise<void> {
  const { server, desktop } = bootstrap;
  // server.send soket yoksa senkron olarak kuyruğa ekler, teslimde çözülür.
  const sends = backlog.envelopes.map(envelope =>
    server.send(desktop, envelope)
  );
  return (async () => {
    await Promise.all(sends);
  })();
}
