import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { parseRunOptions, runAndroid } from './android-run.mjs';
import { runApkMenu } from './apk-menu.mjs';

export function menuAction(choice) {
  return { '1': 'build', '2': 'debug', '0': 'exit' }[choice.trim()] || null;
}

export async function main(args) {
  const options = parseRunOptions(args);
  if (options.help) {
    console.log('runapp_or_build_apk.bat: 1. BUILD APK / 2. RUN DEBUG');
    console.log('Opsi: --no-sync, --source <path>, --list, --serial <serial>, --avd <name>, --headless, --timeout <detik>');
    return;
  }
  if (options.list || options.serial || options.avd) return runAndroid({ ...options, configuration: 'Debug' });
  const reader = createInterface({ input: process.stdin, output: process.stdout, terminal: Boolean(process.stdin.isTTY) });
  const input = { reader, lines: reader[Symbol.asyncIterator]() };
  reader.on('SIGINT', () => reader.close());
  try {
    for (;;) {
      console.log('\n=== EPStudio ANDROID ===\n1. BUILD APK\n2. RUN DEBUG\n0. Keluar');
      process.stdout.write('Pilih [1/2/0]: ');
      const answer = await input.lines.next();
      if (answer.done) return;
      const action = menuAction(answer.value);
      if (action === 'exit') return;
      if (action === 'build') return await runApkMenu({ ...options,
        configuration: args.includes('--configuration') ? options.configuration : null }, input);
      if (action === 'debug') return await runAndroid({ ...options, configuration: 'Debug' }, input);
      console.log('Pilihan tidak valid.');
    }
  } finally { reader.close(); }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { await main(process.argv.slice(2)); }
  catch (error) { console.error('[ERROR] ' + error.message); process.exitCode = 1; }
}
