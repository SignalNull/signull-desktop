// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Yeni Signal sürümü çubuğu: sahte latest.yml ile görünür, "Sonra" gizler.
// "Uygulamayı güncelle" tıklanmaz (gerçek build başlatır).
import { createServer } from 'node:http';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { assert } from 'chai';

import * as durations from '../../util/durations/index.std.ts';
import { Bootstrap } from '../bootstrap.node.ts';
import type { App } from '../playwright.node.ts';

describe('mods/update', function (this: Mocha.Suite) {
  this.timeout(durations.MINUTE * 2);

  let server: Server;
  let bootstrap: Bootstrap;
  let app: App;

  beforeEach(async () => {
    server = createServer((_req, res) => {
      res.end('version: 99.0.0\nfiles: []\n');
    });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    process.env.MODS_UPDATE_FEED = `http://127.0.0.1:${port}/latest.yml`;

    bootstrap = new Bootstrap();
    await bootstrap.init();
    app = await bootstrap.link();
  });

  afterEach(async function (this: Mocha.Context) {
    delete process.env.MODS_UPDATE_FEED;
    await bootstrap.maybeSaveLogs(this.currentTest, app);
    await app.close();
    await bootstrap.teardown();
    await new Promise(resolve => server.close(resolve));
  });

  it('yeni sürümde güncelleme çubuğu çıkar ve kapatılabilir', async () => {
    const page = await app.getWindow();
    const banner = page.locator('#signal-mods-update-banner');

    await banner.waitFor();
    assert.include(await banner.textContent(), 'Lütfen uygulamayı güncelleyin');
    assert.isTrue(
      await banner
        .getByRole('button', { name: 'Uygulamayı güncelle' })
        .isVisible()
    );

    await banner.getByRole('button', { name: 'Sonra' }).click();
    await banner.waitFor({ state: 'detached' });
  });
});
