// Copyright 2023 Signal Messenger, LLC
// SPDX-License-Identifier: AGPL-3.0-only

import type { ConversationModel } from '../../models/conversations.preload.ts';
import { sendReceipts as sendReceiptsTask } from '../../util/sendReceipts.preload.ts';
import type {
  ConversationQueueJobBundle,
  ReceiptsJobData,
} from '../conversationJobQueue.preload.ts';
import { shouldSendToConversation } from './shouldSendToConversation.dom.ts';
// MOD HOOK: sohbet başına okundu bilgisi (bkz. ts/mods/security/shield/)
import { isReceiptBlockedByShield } from '../../mods/security/shield/hooks.std.ts';

export async function sendReceipts(
  conversation: ConversationModel,
  { log }: ConversationQueueJobBundle,
  data: ReceiptsJobData
): Promise<void> {
  if (
    !shouldSendToConversation(conversation, {
      log,
      shouldSendToTerminatedGroups: true,
    })
  ) {
    return;
  }
  // MOD HOOK: sohbet başına okundu bilgisi (bkz. ts/mods/security/shield/)
  if (isReceiptBlockedByShield(data.receiptsType, conversation.id)) {
    log.info('mods: receipts blocked for this conversation');
    return;
  }
  await sendReceiptsTask({
    log,
    receipts: data.receipts,
    type: data.receiptsType,
  });
}
