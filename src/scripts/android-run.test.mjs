import test from 'node:test';
import assert from 'node:assert/strict';
import { menuAction } from './android-menu.mjs';
import { apkConfiguration } from './apk-menu.mjs';
import { parseDevices, avdName, combineTargets, runtimeForAbis, parseRunOptions,
  AndroidClient, waitForBoot, deploy, buildArgs } from './android-run.mjs';

test('main menu separates APK build from debug target selection', () => {
  assert.equal(menuAction('1'), 'build');
  assert.equal(menuAction('2'), 'debug');
  assert.equal(menuAction('0'), 'exit');
  assert.equal(menuAction('3'), null);
});

test('APK menu selects Debug or Release explicitly and allows cancellation', () => {
  assert.equal(apkConfiguration('1'), 'Debug');
  assert.equal(apkConfiguration('2'), 'Release');
  assert.equal(apkConfiguration('0'), null);
  assert.equal(apkConfiguration('invalid'), undefined);
});

test('ADB inventory preserves physical/network serials and non-ready states', () => {
  const devices = parseDevices('List of devices attached\r\nPHONE123 device product:p model:Pixel_8 device:d\r\n'
    + '192.0.2.1:5555 device model:Test_Phone\nPHONE2 unauthorized\nemulator-5554 offline\nUSB no permissions (access denied)\n');
  assert.equal(devices.length, 5);
  assert.equal(devices[0].model, 'Pixel 8');
  assert.equal(devices[1].serial, '192.0.2.1:5555');
  assert.deepEqual(devices.map(item => item.ready), [true, true, false, false, false]);
});

test('already running AVD is offered once, alongside each connected device', () => {
  const devices = [{ kind: 'device', serial: 'PHONE', ready: true },
    { kind: 'device', serial: 'emulator-5554', avd: 'Pixel_API_35', ready: true }];
  const targets = combineTargets(devices, ['Pixel_API_35', 'Pixel_API_36']);
  assert.equal(targets.length, 3);
  assert.equal(targets[2].name, 'Pixel_API_36');
  assert.equal(avdName('Pixel_API_35\r\nOK\r\n'), 'Pixel_API_35');
});

test('APK runtime follows the native ABI instead of assuming ARM64 for emulators', () => {
  assert.equal(runtimeForAbis('x86_64,arm64-v8a'), 'android-x64');
  assert.equal(runtimeForAbis('arm64-v8a,armeabi-v7a'), 'android-arm64');
  assert.equal(runtimeForAbis('armeabi-v7a,armeabi'), 'android-arm');
  assert.equal(runtimeForAbis('arm64-v8a,armeabi-v7a', 'android-arm'), 'android-arm');
  assert.throws(() => runtimeForAbis('x86_64', 'android-arm64'), /tidak cocok/);
  assert.throws(() => runtimeForAbis('x86'), /belum didukung/);
});

test('ambiguous selection and invalid run options fail before starting an emulator', () => {
  assert.throws(() => parseRunOptions(['--serial', 'PHONE', '--avd', 'Pixel']), /salah satu/);
  assert.throws(() => parseRunOptions(['--timeout', '0']), /10 sampai 900/);
  assert.throws(() => parseRunOptions(['--runtime', 'windows-x64']), /--runtime/);
  assert.throws(() => parseRunOptions(['--serial']), /belum diisi/);
  assert.equal(parseRunOptions(['--list']).list, true);
});

test('inventory identifies running emulators using their own explicit ADB serial', async () => {
  const calls = [];
  const client = new AndroidClient({ adb: 'adb', emulator: process.execPath }, async (command, args) => {
    calls.push([command, args]);
    if (args[0] === 'devices') return 'List of devices attached\nemulator-5556 device model:SDK\nPHONE device model:Phone';
    if (args[0] === '-list-avds') return 'Pixel_API_35\nPixel_API_36';
    assert.deepEqual(args, ['-s', 'emulator-5556', 'emu', 'avd', 'name']);
    return 'Pixel_API_35\nOK';
  });
  const result = await client.inventory();
  assert.equal(result.targets.length, 3);
  assert.equal(result.targets[0].avd, 'Pixel_API_35');
  assert.equal(result.targets[2].name, 'Pixel_API_36');
  assert.equal(calls.filter(([, args]) => args.includes('emu')).length, 1);
});

test('boot wait sticks to the chosen serial through offline and booting states', async () => {
  let attempts = 0;
  const client = { async adb(serial, args) {
    assert.equal(serial, 'emulator-5558');
    if (args[0] === 'get-state') {
      attempts++;
      if (attempts === 1) throw new Error('device offline');
      return 'device';
    }
    return attempts < 3 ? '' : '1';
  } };
  await waitForBoot(client, 'emulator-5558', { timeoutMs: 1000, pollMs: 1 });
  assert.equal(attempts, 3);
});

test('unauthorized devices stop immediately and are never bypassed', async () => {
  let calls = 0;
  await assert.rejects(waitForBoot({ async adb() { calls++; throw new Error('device unauthorized'); } },
    'PHONE', { timeoutMs: 1000, pollMs: 1 }), /unauthorized/);
  assert.equal(calls, 1);
});

test('deploy installs and starts only the chosen serial, resolving the MAUI launcher', async () => {
  const calls = [];
  const client = { async adb(serial, args) {
    assert.equal(serial, 'CHOSEN'); calls.push(args);
    if (args[0] === 'get-state') return 'device';
    if (args[0] === 'install') return 'Performing Streamed Install\nSuccess';
    if (args.includes('resolve-activity')) return 'priority=0\ncom.ismaillowkey.epstudio/crc64test.MainActivity';
    return 'Starting: Intent\nStatus: ok\nActivity: com.ismaillowkey.epstudio/crc64test.MainActivity';
  } };
  await deploy(client, 'CHOSEN', 'D:/folder with spaces/EPStudio.apk', 'com.ismaillowkey.epstudio');
  assert.deepEqual(calls[1], ['install', '-r', 'D:/folder with spaces/EPStudio.apk']);
  assert.deepEqual(calls.at(-1), ['shell', 'am', 'start', '-W', '-n', 'com.ismaillowkey.epstudio/crc64test.MainActivity']);
  assert.equal(calls.some(args => args.includes('uninstall') || args.includes('clear')), false);
});

test('install failure leaves app data intact and never launches a stale app', async () => {
  const calls = [];
  const client = { async adb(serial, args) {
    calls.push(args);
    return args[0] === 'get-state' ? 'device' : 'Failure [INSTALL_FAILED_UPDATE_INCOMPATIBLE]';
  } };
  await assert.rejects(deploy(client, 'CHOSEN', 'EPStudio.apk', 'com.ismaillowkey.epstudio'), /Install APK gagal/);
  assert.equal(calls.length, 2);
});

test('disconnected target fails without installing on another connected device', async () => {
  const calls = [];
  const client = { async adb(serial, args) { calls.push([serial, args]); return 'offline'; } };
  await assert.rejects(deploy(client, 'MISSING', 'EPStudio.apk', 'com.ismaillowkey.epstudio'), /tidak lagi siap/);
  assert.deepEqual(calls, [['MISSING', ['get-state']]]);
});

test('launch timeout is reported as failure even when ADB returns exit code zero', async () => {
  const client = { async adb(serial, args) {
    if (args[0] === 'get-state') return 'device';
    if (args[0] === 'install') return 'Success';
    if (args.includes('resolve-activity')) return 'com.ismaillowkey.epstudio/crc64test.MainActivity';
    return 'Status: timeout';
  } };
  await assert.rejects(deploy(client, 'CHOSEN', 'EPStudio.apk', 'com.ismaillowkey.epstudio'), /gagal dibuka/);
});

test('build forwarding preserves source paths and the runtime chosen from the target', () => {
  const args = buildArgs(parseRunOptions(['--no-sync', '--source', 'D:/my MPS/source']), 'android-x64');
  assert.deepEqual(args.slice(1), ['android', '--configuration', 'Debug', '--runtime', 'android-x64', '--no-sync', '--source', 'D:/my MPS/source']);
});
