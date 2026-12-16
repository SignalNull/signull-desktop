// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// 42: başka hesaptan aktarılan grup daveti (SIGNULL_GROUP_INVITE) hedef
// profilde açılır. Hedef kapalıyken davet açılışta okunur; açıkken ikinci
// örnek tek-örnek kilidine takılır ve daveti çalışan sürece iletir. Profil
// seçicinin kendisi yerel (native) iletişim kutusu olduğundan burada sınanmaz;
// seçici sonrası başlatılan süreç bu testteki ikinci örnekle aynı yoldan gider.
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { dirname, join } from 'node:path';
import { assert } from 'chai';
import electronPath from 'electron';
import { expect } from 'playwright/test';
import {
  type Group,
  type PrimaryDevice,
  Proto,
  StorageState,
  loadCertificates,
} from '@signalapp/mock-server';

import * as durations from '../../../util/durations/index.std.ts';
import * as Bytes from '../../../Bytes.std.ts';
import { SignalService as DesktopProto } from '../../../protobuf/index.std.ts';
import { groupInvitesRoute } from '../../../util/signalRoutes.std.ts';
import { toWebSafeBase64 } from '../../../util/webSafeBase64.std.ts';
import { Bootstrap } from '../../bootstrap.node.ts';
import type { App } from '../../playwright.node.ts';

const GROUP_TITLE = 'Davet grubu';
const CI_SCRIPT = join(__dirname, '..', '..', '..', '..', 'ci.js');

function inviteLink(group: Group): string {
  const { inviteLinkPassword } = group.state;
  assert.isOk(inviteLinkPassword, 'Grubun davet parolası olmalı');
  const bytes = DesktopProto.GroupInviteLink.encode({
    contents: {
      contentsV1: { groupMasterKey: group.masterKey, inviteLinkPassword },
    },
  });
  return groupInvitesRoute
    .toAppUrl({ inviteCode: toWebSafeBase64(Bytes.toBase64(bytes)) })
    .toString();
}

describe('mods/core/invite', function (this: Mocha.Suite) {
  this.timeout(durations.MINUTE * 3);

  let bootstrap: Bootstrap;
  let app: App;
  let group: Group;

  beforeEach(async () => {
    bootstrap = new Bootstrap({ contactCount: 1 });
    await bootstrap.init();
    const { phone } = bootstrap;
    const [admin] = bootstrap.contacts as [PrimaryDevice];
    await phone.setStorageState(
      StorageState.getEmpty().updateAccount({
        profileKey: phone.profileKey.serialize(),
      })
    );
    app = await bootstrap.link();
    group = await admin.createGroup({
      title: GROUP_TITLE,
      members: [admin],
      addFromInviteLink: Proto.AccessControl.AccessRequired.ANY,
      inviteLinkPassword: randomBytes(16),
    });
  });

  afterEach(async function (this: Mocha.Context) {
    delete process.env.SIGNULL_GROUP_INVITE;
    await bootstrap.maybeSaveLogs(this.currentTest, app);
    await app.close();
    await bootstrap.teardown();
  });

  it('kapalı hedef profil daveti açılışta açar', async () => {
    await app.close();
    process.env.SIGNULL_GROUP_INVITE = inviteLink(group);
    app = await bootstrap.startApp();
    delete process.env.SIGNULL_GROUP_INVITE;

    const page = await app.getWindow();
    const dialog = page.getByRole('dialog', { name: GROUP_TITLE });
    await expect(dialog).toBeVisible({ timeout: 30_000 });
    await expect(dialog.getByText('Grup · 1 üye')).toBeVisible();
    await dialog.getByRole('button', { name: 'İptal' }).click();
  });

  it('açık hedef profil daveti ikinci örnekten alır', async () => {
    const page = await app.getWindow();
    await page.locator('#LeftPane').waitFor();

    const { port } = bootstrap.server.address();
    const url = `https://localhost:${port}`;
    const config = JSON.stringify({
      ...(await loadCertificates()),
      ciMode: 'full',
      buildExpiration: Date.now() + durations.MONTH,
      storagePath: dirname(bootstrap.logsDir),
      storageProfile: 'mock',
      serverUrl: url,
      storageUrl: `${url}/storageService`,
      resourcesUrl: `${url}/updates2`,
      sfuUrl: `${url}/callingService`,
      cdn: { '0': url, '2': url, '3': `${url}/cdn3` },
      updatesEnabled: false,
      directoreType: 'cdsi',
      directoryCDSIUrl: url,
      directoryCDSIMRENCLAVE:
        '51133fecb3fa18aaf0c8f64cb763656d3272d9faaacdb26ae7df082e414fb142',
    });
    const second = spawn(electronPath as unknown as string, [CI_SCRIPT], {
      stdio: 'ignore',
      env: {
        ...process.env,
        MOCK_TEST: 'true',
        SIGNAL_CI_CONFIG: config,
        SIGNULL_GROUP_INVITE: inviteLink(group),
      },
    });
    const code = await new Promise<number | null>((resolve, reject) => {
      second.once('error', reject);
      second.once('exit', resolve);
    });
    assert.strictEqual(code, 0, 'ikinci örnek kilide takılıp çıkmalı');

    const dialog = page.getByRole('dialog', { name: GROUP_TITLE });
    await expect(dialog).toBeVisible({ timeout: 30_000 });
    await expect(dialog.getByText('Grup · 1 üye')).toBeVisible();
    await dialog.getByRole('button', { name: 'İptal' }).click();
  });
});
