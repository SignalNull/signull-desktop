// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil
// oxlint-disable no-console, no-await-in-loop -- benchmark betiği

// Kapalı uygulamada bekleyen büyük backlog ile açılış süresini ölçer.
// Hesap bağlanır, gelen kutusu açılana kadar beklenir, kapatılır; sonra
// karışık zarflar (bkz. backlog.node.ts) kuyruklanıp uygulama açılır.
//   LIBSIGNAL_TESTING=1 BACKLOG_COUNT=3000 RUNS=3 \
//   SYNC_MODS='{"sync.coalesce-ui":false}' [PROFILE=1] [MODS_SCREENSHOT_DIR=..] \
//   node --import tsx ts/test-mock/mods/sync/backlog_bench.node.ts
// Çıktı: koşu başına JSON (messagesDuration = Signal'in "App loaded"
// ölçümü, ön yükleme/bağlanma hariç; renderer*Ms = CDP ana iş parçacığı CPU
// süresi; sqlMs = SQL kümülatif süresi; receipts* = alındı bilgisi sonuçları,
// modlu/modsuz eşit olmalı). PROFILE=1: Redux eylem sayıları, renderer CPU
// profili (öz/kapsayıcı), SQL ilk 10, log kalıpları.
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import { drop } from '../../../util/drop.std.ts';
import { Bootstrap } from '../../bootstrap.node.ts';
import type { App, AppLoadedInfoType } from '../../playwright.node.ts';
import {
  buildBacklog,
  linkAndSettle,
  prepareBacklogGroup,
  queueBacklog,
} from './backlog.node.ts';

const COUNT = Number(process.env.BACKLOG_COUNT ?? 3000);
const RUNS = Number(process.env.RUNS ?? 3);
const PROFILE = Boolean(process.env.PROFILE);
const MOD_SETTINGS: Record<string, unknown> = process.env.SYNC_MODS
  ? JSON.parse(process.env.SYNC_MODS)
  : {};

type ProfileNode = {
  id: number;
  callFrame: { functionName: string; url: string; lineNumber: number };
  hitCount?: number;
  children?: Array<number>;
};

type CpuProfile = {
  nodes: Array<ProfileNode>;
  startTime: number;
  endTime: number;
  samples: Array<number>;
  timeDeltas: Array<number>;
};

function nodeKey(node: ProfileNode): string {
  const { functionName, url, lineNumber } = node.callFrame;
  const file = url.split('/').pop() ?? url;
  return `${functionName || '(anon)'} ${file}:${lineNumber}`;
}

function topEntries(map: Map<string, number>, total: number): Array<string> {
  return [...map.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 45)
    .map(
      ([key, us]) =>
        `${(us / 1000).toFixed(0).padStart(7)}ms ${((us / total) * 100)
          .toFixed(1)
          .padStart(5)}% ${key}`
    );
}

/** CPU profilinden öz (self) ve kapsayıcı (inclusive) süreler. */
function summarizeProfile(profile: CpuProfile): Array<string> {
  const byId = new Map(profile.nodes.map(n => [n.id, n]));
  const parent = new Map<number, number>();
  for (const node of profile.nodes) {
    for (const child of node.children ?? []) {
      parent.set(child, node.id);
    }
  }
  const self = new Map<string, number>();
  const inclusive = new Map<string, number>();
  profile.samples.forEach((id, i) => {
    const us = profile.timeDeltas[i] ?? 0;
    const leaf = byId.get(id);
    if (!leaf) {
      return;
    }
    self.set(nodeKey(leaf), (self.get(nodeKey(leaf)) ?? 0) + us);
    const seen = new Set<string>();
    for (let cur: number | undefined = id; cur != null; cur = parent.get(cur)) {
      const node = byId.get(cur);
      if (!node) {
        break;
      }
      const key = nodeKey(node);
      if (!seen.has(key)) {
        seen.add(key);
        inclusive.set(key, (inclusive.get(key) ?? 0) + us);
      }
    }
  });
  const total = profile.endTime - profile.startTime;
  return [
    '[self]',
    ...topEntries(self, total),
    '[inclusive]',
    ...topEntries(inclusive, total),
  ];
}

async function readLogLines(logsDir: string): Promise<Array<string>> {
  const out = new Array<string>();
  for (const file of await readdir(logsDir)) {
    out.push(...(await readFile(join(logsDir, file), 'utf8')).split('\n'));
  }
  return out;
}

function readSqlStats(lines: ReadonlyArray<string>): string | undefined {
  // Son eşleşme: ilk "App Load" satırı bağlama (link) oturumuna ait.
  const line = lines.findLast(l => l.includes("during 'App Load'"));
  return line?.replaceAll(' ||| ', '\n    ');
}

/** Açılıştan sonraki log satırlarını mesaj kalıbına göre sayar. */
function summarizeLogs(lines: ReadonlyArray<string>, since: number): string {
  const counts = new Map<string, number>();
  let total = 0;
  for (const line of lines) {
    let parsed: { time?: string; msg?: string };
    try {
      parsed = JSON.parse(line);
    } catch {
      continue;
    }
    if (!parsed.time || Date.parse(parsed.time) < since || !parsed.msg) {
      continue;
    }
    total += 1;
    const key = parsed.msg.replace(/[0-9a-f-]{8,}|\d+/gi, '#').slice(0, 70);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const top = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 25)
    .map(([k, n]) => `${String(n).padStart(7)} ${k}`);
  return [`log lines since start: ${total}`, ...top].join('\n');
}

async function runOnce(run: number): Promise<Record<string, number>> {
  const bootstrap = new Bootstrap({ benchmark: true });
  await bootstrap.init();
  let app: App | undefined;
  try {
    const group = await prepareBacklogGroup(bootstrap);
    await linkAndSettle(bootstrap);

    const userData = dirname(bootstrap.ephemeralConfigPath);
    await writeFile(join(userData, 'mods.json'), JSON.stringify(MOD_SETTINGS));

    const backlog = await buildBacklog(bootstrap, group, COUNT);
    const delivered = queueBacklog(bootstrap, backlog);

    const start = Date.now();
    app = await bootstrap.startApp();
    const page = await app.getWindow();
    const cdp = await page.context().newCDPSession(page);
    // reduxStore/reduxActions sadece preload'un izole dünyasında.
    const contexts = new Array<{ id: number; name: string }>();
    cdp.on('Runtime.executionContextCreated', ev => {
      contexts.push({ id: ev.context.id, name: ev.context.name });
    });
    await cdp.send('Runtime.enable');
    // Ana iş parçacığı CPU süresi: makine yükünden duvar saatine göre daha az etkilenir.
    await cdp.send('Performance.enable');
    const readMetrics = async (): Promise<Record<string, number>> => {
      const { metrics } = await cdp.send('Performance.getMetrics');
      return Object.fromEntries(metrics.map(m => [m.name, m.value]));
    };
    const metricsBefore = await readMetrics();
    const isolated = contexts.find(c => c.name.includes('Isolated'));
    if (!isolated) {
      throw new Error(`izole bağlam yok: ${JSON.stringify(contexts)}`);
    }
    const evalIsolated = async (
      expression: string,
      awaitPromise = true
    ): Promise<unknown> =>
      (
        await cdp.send('Runtime.evaluate', {
          expression,
          contextId: isolated.id,
          awaitPromise,
          returnByValue: true,
        })
      ).result.value;

    // Sayfa içi zaman damgaları (performance.now, pencere açılışından beri):
    // sohbet listesinin ilk satırı ve backlog bitişi. Playwright yoklaması
    // meşgul ana iş parçacığında gecikebildiği için sayfada ölçülür.
    await evalIsolated(
      `(() => {
        const probe = (window.__benchProbe = {});
        const check = () => {
          if (probe.firstRow == null && document.querySelector('#LeftPane [data-testid]')) {
            probe.firstRow = performance.now();
          }
          const store = window.reduxStore;
          if (probe.loaded == null && store && store.getState().app.hasInitialLoadCompleted) {
            probe.loaded = performance.now();
          }
        };
        new MutationObserver(check).observe(document, { childList: true, subtree: true });
        const timer = setInterval(() => { check(); if (probe.loaded != null) clearInterval(timer); }, 20);
        check();
      })()`,
      false
    );

    if (PROFILE) {
      await evalIsolated(`(async () => {
        while (!window.reduxActions) { await new Promise(r => setTimeout(r, 5)); }
        const counts = (window.__benchActions = {});
        for (const [duck, fns] of Object.entries(window.reduxActions)) {
          for (const [name, fn] of Object.entries(fns)) {
            if (typeof fn !== 'function') continue;
            fns[name] = (...args) => {
              const key = duck + '.' + name;
              counts[key] = (counts[key] || 0) + 1;
              return fn(...args);
            };
          }
        }
      })()`);
      await cdp.send('Profiler.enable');
      await cdp.send('Profiler.setSamplingInterval', { interval: 1000 });
      await cdp.send('Profiler.start');
    }

    const shotDir = process.env.MODS_SCREENSHOT_DIR;
    const shots = shotDir
      ? (async () => {
          for (let i = 1; i <= 6; i += 1) {
            await new Promise(resolve => setTimeout(resolve, 1500));
            await page
              .screenshot({ path: join(shotDir, `backlog-${run}-${i}.png`) })
              .catch(() => undefined);
          }
        })()
      : Promise.resolve();

    // app.waitUntilLoaded() 30 sn'de zaman aşımına uğrar; büyük backlog için uzun bekle.
    const info = (await page.evaluate(
      `window.SignalCI.waitForEvent('app-loaded', { timeout: ${10 * 60 * 1000} })`
    )) as AppLoadedInfoType;
    const totalMs = Date.now() - start;
    await delivered;
    await shots;
    const probe = (await evalIsolated('window.__benchProbe')) as {
      firstRow?: number;
      loaded?: number;
    };
    const metricsAfter = await readMetrics();
    const cpuDelta = (name: string) =>
      Math.round(
        ((metricsAfter[name] ?? 0) - (metricsBefore[name] ?? 0)) * 1000
      );
    const firstRowMs = Math.round(probe.firstRow ?? -1);
    const inPageLoadedMs = Math.round(probe.loaded ?? -1);

    if (PROFILE) {
      const { profile } = (await cdp.send('Profiler.stop')) as unknown as {
        profile: CpuProfile;
      };
      const actions = (await evalIsolated?.('window.__benchActions')) as Record<
        string,
        number
      >;
      console.log(`--- run ${run} redux actions ---`);
      console.log(
        Object.entries(actions)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 20)
          .map(([k, n]) => `${String(n).padStart(7)} ${k}`)
          .join('\n')
      );
      console.log(`--- run ${run} renderer CPU ---`);
      console.log(summarizeProfile(profile).join('\n'));
    }

    await app.close();
    app = undefined;

    const lines = await readLogLines(bootstrap.logsDir);
    const sqlLine = readSqlStats(lines);
    const runLines = lines.filter(l => {
      const time = /"time":"([^"]+)"/.exec(l)?.[1];
      return time != null && Date.parse(time) >= start;
    });
    const sqlMs = Number(
      /Total cumulative duration of all SQL queries during this epoch: ([\d.]+)ms/.exec(
        sqlLine ?? ''
      )?.[1] ?? -1
    );
    if (PROFILE) {
      console.log(`--- run ${run} SQL ---`);
      console.log(sqlLine);
      console.log(summarizeLogs(lines, start));
      console.log(
        lines
          .filter(l =>
            /mods:sync|emitting 'empty'|App loaded|startProcessingQueue|onEmpty|No message for receipt|Dropping a receipt|updateMessageWithReceipts/.test(
              l
            )
          )
          .slice(-40)
          .join('\n')
      );
    }

    const messagesDuration =
      info.loadTime -
      info.preloadTime -
      info.preloadCompileTime -
      info.connectTime;
    return {
      envelopes: backlog.envelopes.length,
      messagesDuration,
      loadTime: info.loadTime,
      totalMs,
      firstRowMs,
      inPageLoadedMs,
      rendererTaskMs: cpuDelta('TaskDuration'),
      rendererScriptMs: cpuDelta('ScriptDuration'),
      sqlMs: Math.round(sqlMs),
      // Alındı bilgisi işleme sonuçları: modlu ve modsuz koşuda aynı olmalı.
      receiptsNoMessage: runLines.filter(l =>
        l.includes('No message for receipt')
      ).length,
      receiptsDropped: runLines.filter(l => l.includes('Dropping a receipt'))
        .length,
      readSyncsNotFound: runLines.filter(
        l => l.includes('ReadSyncs') && l.includes('not found:')
      ).length,
      envelopesPerSec: (backlog.envelopes.length * 1000) / messagesDuration,
    };
  } finally {
    await app?.close();
    await bootstrap.teardown();
  }
}

async function main(): Promise<void> {
  console.log(
    `backlog=${COUNT} runs=${RUNS} mods=${JSON.stringify(MOD_SETTINGS)}`
  );
  const results = new Array<Record<string, number>>();
  for (let run = 0; run < RUNS; run += 1) {
    const result = await runOnce(run);
    console.log(`run=${run} ${JSON.stringify(result)}`);
    results.push(result);
  }
  const keys = Object.keys(results[0] ?? {});
  const mean = Object.fromEntries(
    keys.map(k => [
      k,
      Math.round(results.reduce((s, r) => s + (r[k] ?? 0), 0) / results.length),
    ])
  );
  console.log(`mean ${JSON.stringify(mean)}`);
}

async function runBench(): Promise<void> {
  try {
    await main();
    process.exit(0);
  } catch (error) {
    console.error(error);
    process.exit(1);
  }
}

drop(runBench());
