import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { parseOptions } from './lib.mjs';
import { buildApk, buildArgs } from './android-run.mjs';

export function apkConfiguration(choice) {
  if (choice.trim() === '1') return 'Debug';
  if (choice.trim() === '2') return 'Release';
  if (choice.trim() === '0') return null;
  return undefined;
}

export async function runApkMenu(options, input) {
  let configuration = options.configuration;
  if (!configuration) {
    const reader = input?.reader || createInterface({ input: process.stdin, output: process.stdout, terminal: Boolean(process.stdin.isTTY) });
    const lines = input?.lines || reader[Symbol.asyncIterator]();
    if (!input) reader.on('SIGINT', () => reader.close());
    try {
      for (;;) {
        console.log('\n=== BUILD APK - EPStudio ===\n1. DEBUG APK\n2. RELEASE APK\n0. Keluar');
        process.stdout.write('Pilih [1/2/0]: ');
        const answer = await lines.next();
        if (answer.done) return;
        configuration = apkConfiguration(answer.value);
        if (configuration === null) return;
        if (configuration) break;
        console.log('Pilihan tidak valid.');
      }
    } finally { if (!input) reader.close(); }
  }
  await buildApk(buildArgs({ ...options, configuration }, options.runtime || 'android-arm64'));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const options = parseOptions(process.argv.slice(2));
    if (options.run || options.simulator) throw new Error('Gunakan menu RUN DEBUG pada runapp_or_build_apk.bat.');
    await runApkMenu(options);
  } catch (error) { console.error('[ERROR] ' + error.message); process.exitCode = 1; }
}
