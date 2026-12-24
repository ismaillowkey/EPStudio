import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import net from 'node:net';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { setTimeout as sleep } from 'node:timers/promises';
import { createInterface } from 'node:readline';
import { root, programRoot, assertManaged, version } from './lib.mjs';

const execFileAsync = promisify(execFile);

export async function capture(command, args, timeout = 15000) {
  try {
    const result = await execFileAsync(command, args, { windowsHide: true, timeout, maxBuffer: 4 * 1024 * 1024 });
    return result.stdout.trim();
  } catch (error) {
    throw new Error(path.basename(command) + ': ' + (error.stderr?.trim() || error.stdout?.trim() || error.message));
  }
}

export function findSdk() {
  const candidates = [process.env.EPSTUDIO_ANDROID_SDK, process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT,
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Android', 'Sdk'),
    'C:/Program Files (x86)/Android/android-sdk', 'C:/Android/android-sdk',
    path.join(os.homedir(), 'Library', 'Android', 'sdk'), path.join(os.homedir(), 'Android', 'Sdk')].filter(Boolean);
  const executable = process.platform === 'win32' ? 'adb.exe' : 'adb';
  const sdk = candidates.find(candidate => fs.existsSync(path.join(candidate, 'platform-tools', executable)));
  if (!sdk) throw new Error('ADB tidak ditemukan. Set EPSTUDIO_ANDROID_SDK ke folder Android SDK.');
  return { sdk: path.resolve(sdk), adb: path.join(sdk, 'platform-tools', executable),
    emulator: path.join(sdk, 'emulator', process.platform === 'win32' ? 'emulator.exe' : 'emulator') };
}

export function parseDevices(text) {
  return text.split(/\r?\n/).flatMap(line => {
    line = line.trim();
    if (!line || /^(List of devices|\*|adb server|adb:)/i.test(line)) return [];
    const match = line.match(/^(\S+)\s+(device|offline|unauthorized|recovery|sideload|bootloader|authorizing|connecting|no permissions)\b(.*)$/);
    if (!match) return [];
    const [, serial, state, details] = match;
    const model = details.match(/\bmodel:(\S+)/)?.[1]?.replaceAll('_', ' ');
    return [{ kind: 'device', serial, state, model: model || serial, ready: state === 'device', avd: null }];
  });
}

export function avdName(text) {
  return text.split(/\r?\n/).map(line => line.trim()).find(line => line && line !== 'OK' && !/^(KO:|error:)/i.test(line)) || null;
}

export function combineTargets(devices, avds) {
  const running = new Set(devices.filter(device => device.ready && device.avd).map(device => device.avd));
  return [...devices, ...avds.filter(name => !running.has(name)).map(name => ({ kind: 'avd', name, ready: true }))];
}

export function runtimeForAbis(text, requested) {
  const mappings = { 'arm64-v8a': 'android-arm64', x86_64: 'android-x64', 'armeabi-v7a': 'android-arm' };
  const supported = [...new Set(text.split(',').map(abi => mappings[abi.trim()]).filter(Boolean))];
  if (requested && !supported.includes(requested))
    throw new Error('Runtime ' + requested + ' tidak cocok dengan ABI perangkat: ' + text);
  if (!supported.length) throw new Error('ABI perangkat belum didukung: ' + text);
  return requested || supported[0];
}

export function parseRunOptions(args) {
  const options = { serial: null, avd: null, list: false, headless: false, help: false,
    source: null, sync: true, configuration: 'Debug', runtime: null, timeout: 300 };
  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    if (arg === '--list') options.list = true;
    else if (arg === '--headless') options.headless = true;
    else if (arg === '--no-sync') options.sync = false;
    else if (arg === '--help' || arg === '-h') options.help = true;
    else if (['--serial', '--avd', '--source', '--configuration', '--runtime', '--timeout'].includes(arg)) {
      if (!args[index + 1] || args[index + 1].startsWith('--')) throw new Error('Nilai belum diisi: ' + arg);
      options[arg.slice(2)] = args[++index];
    } else throw new Error('Opsi tidak dikenal: ' + arg);
  }
  if (options.serial && options.avd) throw new Error('Pilih salah satu: --serial atau --avd.');
  if (!['Debug', 'Release'].includes(options.configuration)) throw new Error('--configuration harus Debug atau Release.');
  if (options.runtime && !['android-arm64', 'android-x64', 'android-arm'].includes(options.runtime))
    throw new Error('--runtime harus android-arm64, android-x64, atau android-arm.');
  options.timeout = Number(options.timeout);
  if (!Number.isInteger(options.timeout) || options.timeout < 10 || options.timeout > 900)
    throw new Error('--timeout harus 10 sampai 900 detik.');
  return options;
}

export class AndroidClient {
  constructor(tools, execute = capture) { this.tools = tools; this.execute = execute; }
  adb(serial, args, timeout) { return this.execute(this.tools.adb, ['-s', serial, ...args], timeout); }

  async inventory() {
    const devices = parseDevices(await this.execute(this.tools.adb, ['devices', '-l']));
    const issues = [];
    let avds = [];
    if (fs.existsSync(this.tools.emulator)) {
      try {
        avds = (await this.execute(this.tools.emulator, ['-list-avds'])).split(/\r?\n/)
          .map(line => line.trim()).filter(line => line && !/^(INFO|WARNING|ERROR)\s*[|:]/.test(line));
      } catch (error) { issues.push('Daftar emulator tidak tersedia: ' + error.message); }
    } else issues.push('Android Emulator tidak terpasang; perangkat ADB tetap dapat dipilih.');
    const emulators = devices.filter(device => device.ready && device.serial.startsWith('emulator-'));
    const names = await Promise.allSettled(emulators.map(device => this.adb(device.serial, ['emu', 'avd', 'name'], 5000)));
    names.forEach((result, index) => {
      if (result.status === 'fulfilled') emulators[index].avd = avdName(result.value);
      else issues.push('Nama emulator ' + emulators[index].serial + ' tidak terbaca: ' + result.reason.message);
    });
    return { targets: combineTargets(devices, avds), issues };
  }
}

export function renderTargets(inventory, write = console.log) {
  write('\n=== RUN ANDROID - EPStudio ===');
  inventory.targets.forEach((target, index) => {
    const label = target.kind === 'avd' ? '[EMULATOR] ' + target.name + ' (belum aktif)'
      : (target.serial.startsWith('emulator-') ? '[EMULATOR AKTIF] ' : '[ADB] ')
        + (target.avd || target.model) + ' - ' + target.serial + ' [' + target.state + ']';
    write((index + 1) + '. ' + label);
  });
  if (!inventory.targets.length) write('Belum ada perangkat ADB atau emulator yang tersedia.');
  for (const issue of inventory.issues) write('[INFO] ' + issue);
  write('R. Refresh daftar');
  write('0. Keluar');
}

function assertReady(target) {
  if (target.ready) return target;
  throw new Error(target.serial + ' berstatus ' + target.state + '. '
    + (target.state === 'unauthorized' ? 'Izinkan USB debugging pada perangkat, lalu refresh daftar.'
      : 'Sambungkan ulang/tunggu perangkat siap, lalu refresh daftar.'));
}

export async function chooseTarget(client, options, input) {
  if (options.serial || options.avd || options.list) {
    const inventory = await client.inventory();
    renderTargets(inventory);
    if (options.list) return null;
    const target = options.serial ? inventory.targets.find(item => item.kind === 'device' && item.serial === options.serial)
      : inventory.targets.find(item => (item.kind === 'avd' && item.name === options.avd) || (item.kind === 'device' && item.avd === options.avd));
    if (!target) throw new Error('Target tidak ditemukan. Periksa dengan runapp_or_build_apk.bat --list.');
    return assertReady(target);
  }
  const reader = input?.reader || createInterface({ input: process.stdin, output: process.stdout, terminal: Boolean(process.stdin.isTTY) });
  const lines = input?.lines || reader[Symbol.asyncIterator]();
  if (!input) reader.on('SIGINT', () => reader.close());
  try {
    for (;;) {
      const inventory = await client.inventory();
      renderTargets(inventory);
      for (;;) {
        process.stdout.write('Pilih target [nomor/R/0]: ');
        const answer = await lines.next();
        if (answer.done || answer.value.trim() === '0') return null;
        const input = answer.value.trim();
        if (input.toLowerCase() === 'r') break;
        const index = /^\d+$/.test(input) ? Number(input) - 1 : -1;
        if (index < 0 || index >= inventory.targets.length) { console.log('Pilihan tidak valid.'); continue; }
        try { return assertReady(inventory.targets[index]); }
        catch (error) { console.log('[INFO] ' + error.message); break; }
      }
    }
  } finally { if (!input) reader.close(); }
}

async function canListen(port) {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', error => {
      if (['EADDRINUSE', 'EACCES'].includes(error.code)) resolve(false); else reject(error);
    });
    server.listen({ port, host: '127.0.0.1', exclusive: true }, () => server.close(() => resolve(true)));
  });
}

async function freeEmulatorPort() {
  for (let port = 5554; port <= 5584; port += 2) {
    const free = await Promise.all([canListen(port), canListen(port + 1)]);
    if (free.every(Boolean)) return port;
  }
  throw new Error('Tidak ada port emulator yang tersedia (5554-5585).');
}

export async function waitForBoot(client, serial, { timeoutMs, pollMs = 2000, checkProcess = () => {} }) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    checkProcess();
    try {
      const state = await client.adb(serial, ['get-state'], 5000);
      if (state === 'device' && await client.adb(serial, ['shell', 'getprop', 'sys.boot_completed'], 5000) === '1') return;
    } catch (error) {
      if (/unauthorized|no permissions/i.test(error.message)) throw error;
      if (!/offline|not found|no devices|timed out|killed|timeout/i.test(error.message)) throw error;
    }
    await sleep(Math.min(pollMs, Math.max(0, deadline - Date.now())));
  }
  throw new Error('Perangkat ' + serial + ' belum selesai boot. Batas waktu ' + Math.round(timeoutMs / 1000) + ' detik.');
}

async function startEmulator(client, target, options) {
  const port = await freeEmulatorPort();
  const serial = 'emulator-' + port;
  const log = assertManaged(path.join(root, 'build', 'logs', 'emulator-' + target.name.replace(/[^a-z0-9_.-]/gi, '_') + '-' + process.pid + '.log'), root);
  fs.mkdirSync(path.dirname(log), { recursive: true });
  const descriptor = fs.openSync(log, 'a');
  const args = ['-avd', target.name, '-port', String(port), '-no-boot-anim'];
  if (options.headless) args.push('-no-window', '-no-audio');
  let child;
  try {
    child = spawn(client.tools.emulator, args, { cwd: root, windowsHide: true, detached: true,
      stdio: ['ignore', descriptor, descriptor], env: { ...process.env, ANDROID_HOME: client.tools.sdk, ANDROID_SDK_ROOT: client.tools.sdk } });
  } finally { fs.closeSync(descriptor); }
  let launchError;
  child.on('error', error => { launchError = error; });
  child.unref();
  console.log('[EMULATOR] Menyalakan ' + target.name + '; menunggu boot (' + serial + ').');
  console.log('[LOG] ' + log);
  await waitForBoot(client, serial, { timeoutMs: options.timeout * 1000, checkProcess() {
    if (launchError) throw launchError;
    if (child.exitCode !== null && child.exitCode !== 0)
      throw new Error('Emulator berhenti dengan kode ' + child.exitCode + '. Periksa ' + log);
  } });
  const actual = avdName(await client.adb(serial, ['emu', 'avd', 'name']));
  if (actual !== target.name) throw new Error('Target emulator berubah; membatalkan deploy. Diharapkan ' + target.name + ', ditemukan ' + actual);
  return serial;
}

export function projectInfo() {
  const project = fs.readFileSync(path.join(programRoot, 'wrapper', 'EPStudio.App', 'EPStudio.App.csproj'), 'utf8');
  const appId = project.match(/<ApplicationId>([^<]+)<\/ApplicationId>/)?.[1]?.trim();
  if (!appId || !/^[a-zA-Z]\w*(?:\.[a-zA-Z]\w*)+$/.test(appId)) throw new Error('ApplicationId proyek tidak valid.');
  return { appId, version: version() };
}

export function buildArgs(options, runtime) {
  const args = [path.join(programRoot, 'scripts', 'build.mjs'), 'android', '--configuration', options.configuration, '--runtime', runtime];
  if (!options.sync) args.push('--no-sync');
  if (options.source) args.push('--source', options.source);
  return args;
}

export async function buildApk(args) {
  await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { cwd: root, windowsHide: true, stdio: 'inherit' });
    child.once('error', reject);
    child.once('exit', (code, signal) => code === 0 ? resolve() : reject(new Error('Build APK gagal (' + (signal || code) + ').')));
  });
}

export async function deploy(client, serial, apk, appId) {
  if (await client.adb(serial, ['get-state']) !== 'device') throw new Error('Target ADB tidak lagi siap: ' + serial);
  console.log('[INSTALL] ' + serial + ' <- ' + path.basename(apk));
  const installed = await client.adb(serial, ['install', '-r', apk], 180000);
  if (!/\bSuccess\b/.test(installed) || /\bFailure\b/.test(installed)) throw new Error('Install APK gagal: ' + installed);
  const resolved = await client.adb(serial, ['shell', 'cmd', 'package', 'resolve-activity', '--brief',
    '-a', 'android.intent.action.MAIN', '-c', 'android.intent.category.LAUNCHER', appId]);
  const component = resolved.split(/\r?\n/).map(line => line.trim())
    .find(line => line.startsWith(appId + '/') && /^[\w.$/]+$/.test(line));
  if (!component) throw new Error('Launcher EPStudio tidak ditemukan: ' + resolved);
  const launched = await client.adb(serial, ['shell', 'am', 'start', '-W', '-n', component], 30000);
  if (/^\s*(Error|Exception|SecurityException|Failure)\b/im.test(launched) || !/^\s*Status:\s*ok\s*$/im.test(launched))
    throw new Error('Aplikasi gagal dibuka: ' + launched);
  console.log(launched);
  console.log('[OK] EPStudio dibuka pada ' + serial + '.');
}

export async function runAndroid(options, input) {
  const client = new AndroidClient(findSdk());
  const target = await chooseTarget(client, options, input);
  if (!target) return;
  const serial = target.kind === 'avd' ? await startEmulator(client, target, options) : target.serial;
  await waitForBoot(client, serial, { timeoutMs: options.timeout * 1000 });
  const details = await Promise.allSettled([
    client.adb(serial, ['shell', 'getprop', 'ro.product.cpu.abilist']),
    client.adb(serial, ['shell', 'getprop', 'ro.build.version.sdk'])
  ]);
  for (const result of details) if (result.status === 'rejected') throw result.reason;
  const sdk = Number(details[1].value);
  if (!Number.isInteger(sdk) || sdk < 24) throw new Error('EPStudio memerlukan Android API 24+, perangkat ini API ' + details[1].value);
  const runtime = runtimeForAbis(details[0].value, options.runtime);
  console.log('[TARGET] ' + serial + ' / API ' + sdk + ' / ' + runtime);
  await buildApk(buildArgs(options, runtime));
  const info = projectInfo();
  const apk = path.join(root, 'output', 'android', 'EPStudio_v' + info.version + '_' + runtime + '_' + options.configuration + '.apk');
  if (!fs.existsSync(apk)) throw new Error('Hasil APK tidak ditemukan: ' + apk);
  await deploy(client, serial, apk, info.appId);
}
