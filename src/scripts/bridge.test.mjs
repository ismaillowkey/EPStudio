import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { programRoot } from './lib.mjs';

const script = fs.readFileSync(path.join(programRoot, 'wrapper', 'components', 'web', 'epstudio-host.js'), 'utf8');

function host(platform) {
  const packets = [];
  const timers = new Map();
  let nextTimer = 1;
  const send = packet => packets.push(JSON.parse(packet.replace(/^__RawMessage\|/, '')));
  const window = { addEventListener() {} };
  if (platform === 'windows') window.chrome = { webview: { postMessage: send } };
  if (platform === 'android') window.hybridWebViewHost = { sendMessage: send };
  if (platform === 'ios') window.webkit = { messageHandlers: { webwindowinterop: { postMessage: send } } };
  vm.runInNewContext(script, { window, document: {}, setTimeout: fn => {
    const id = nextTimer++; timers.set(id, fn); return id;
  }, clearTimeout: id => timers.delete(id) });
  return { window, packets, timers };
}

for (const platform of ['windows', 'android', 'ios']) {
  test(platform + ': existing save/open contract routes through the MAUI raw-message channel', async () => {
    const { window, packets, timers } = host(platform);
    const save = window.desktop.saveScene('{"format":"epstudio-scene"}');
    const open = window.desktop.openScene();
    assert.equal(packets[0].type, 'saveScene');
    assert.equal(packets[0].payload, '{"format":"epstudio-scene"}');
    assert.equal(packets[1].type, 'openScene');
    window.__epStudioNativeReply({ id: packets[1].id, result: '{"scene":1}' });
    window.__epStudioNativeReply({ id: packets[0].id, result: 'Board.epstudio' });
    assert.equal(await open, '{"scene":1}');
    assert.equal(await save, 'Board.epstudio');
    assert.equal(timers.size, 0);
  });
}

test('native errors and cancellation propagate, with no pending timers', async () => {
  const { window, packets, timers } = host('windows');
  const failure = window.desktop.saveScene('invalid');
  window.__epStudioNativeReply({ id: packets[0].id, error: 'Invalid scene' });
  await assert.rejects(failure, /Invalid scene/);
  const cancelled = window.desktop.openScene();
  window.__epStudioNativeReply({ id: packets[1].id, result: null });
  assert.equal(await cancelled, null);
  assert.equal(timers.size, 0);
});

test('missing native host fails immediately without leaking the request timer', async () => {
  const { window, timers } = host('browser');
  await assert.rejects(window.epStudioHost.ping(), /native host is unavailable/);
  assert.equal(timers.size, 0);
});
