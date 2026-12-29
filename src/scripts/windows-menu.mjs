import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';
import { spawn } from 'node:child_process';
import { root, programRoot, parseOptions } from './lib.mjs';

export function windowsMenuAction(choice) {
  switch (choice.trim()) {
    case '1': return 'run';
    case '2': return 'build';
    case '3': return 'web';
    case '4': return 'portable';
    case '5': return 'installer';
    case '0': return 'exit';
    default: return null;
  }
}

export function parseWindowsArgs(args) {
  const options = { action: null, help: false, forwarded: [] };
  for (let index = 0; index < args.length; index++) {
    if (args[index] === '--help' || args[index] === '-h') options.help = true;
    else if (args[index] === '--action') {
      if (options.action) throw new Error('--action hanya boleh dipakai sekali.');
      options.action = args[++index];
      if (!['run', 'build', 'web', 'portable', 'installer'].includes(options.action)) throw new Error('--action must be run, build, web, portable, or installer.');
    } else options.forwarded.push(args[index]);
  }
  return options;
}

export function windowsCommand(action, forwarded) {
  if (action === 'web') {
    const webArgs = [...forwarded];
    const sourceIndex = webArgs.indexOf('--source');
    if (sourceIndex !== -1 && webArgs[sourceIndex + 1] && !webArgs[sourceIndex + 1].startsWith('--'))
      webArgs[sourceIndex + 1] = path.resolve(root, webArgs[sourceIndex + 1]);
    return { command: 'dotnet', cwd: programRoot, args: ['run', '--project',
      path.join(programRoot, 'tools', 'WebPreview', 'WebPreview.csproj'), '--no-launch-profile', '--', ...webArgs] };
  }
  if (!['run', 'build', 'portable', 'installer'].includes(action)) throw new Error('Aksi Windows tidak valid.');
  const options = parseOptions(forwarded);
  if (options.run || options.simulator) throw new Error('Pilih aksi melalui --action run atau --action build.');
  if (options.runtime && !['win-x64', 'win-arm64'].includes(options.runtime)) throw new Error('Runtime Windows harus win-x64 atau win-arm64.');
  if (action === 'run' && options.configuration && options.configuration !== 'Debug')
    throw new Error('RUN DEBUG memakai Debug; gunakan BUILD WINDOWS untuk konfigurasi Release.');
  const configuration = action === 'run' ? 'Debug' : options.configuration || 'Release';
  if (action === 'installer' && (configuration !== 'Release' || (options.runtime && options.runtime !== 'win-x64')))
    throw new Error('CREATE INSTALLER uses Windows x64 Release.');
  const args = [path.join(programRoot, 'scripts', 'build.mjs'), 'windows', '--configuration', configuration];
  if (action === 'run') args.push('--run');
  if (action === 'portable') args.push('--portable');
  if (action === 'installer') args.push('--installer');
  if (!options.sync) args.push('--no-sync');
  if (options.source) args.push('--source', options.source);
  if (options.runtime) args.push('--runtime', options.runtime);
  return { command: process.execPath, args };
}

async function chooseAction() {
  const reader = createInterface({ input: process.stdin, output: process.stdout, terminal: Boolean(process.stdin.isTTY) });
  const lines = reader[Symbol.asyncIterator]();
  reader.on('SIGINT', () => reader.close());
  try {
    for (;;) {
      console.log('\n=== EPStudio WINDOWS ===\n1. RUN DEBUG\n2. BUILD WINDOWS (WITHOUT RUNTIMES)\n3. PREVIEW WEB (S22)\n4. BUILD PORTABLE (SINGLE EXE)\n5. CREATE INSTALLER (NSIS)\n0. Exit');
      process.stdout.write('Choose [1/2/3/4/5/0]: ');
      const answer = await lines.next();
      if (answer.done) return 'exit';
      const action = windowsMenuAction(answer.value);
      if (action) return action;
      console.log('Pilihan tidak valid.');
    }
  } finally { reader.close(); }
}

async function execute(plan) {
  await new Promise((resolve, reject) => {
    const child = spawn(plan.command, plan.args, { cwd: plan.cwd || root, windowsHide: true, stdio: 'inherit' });
    child.once('error', reject);
    child.once('exit', (code, signal) => code === 0 ? resolve() : reject(new Error('Proses gagal (' + (signal || code) + ').')));
  });
}

export async function main(args) {
  const options = parseWindowsArgs(args);
  if (options.help) {
    console.log('1. RUN DEBUG / 2. BUILD WINDOWS (WITHOUT RUNTIMES) / 3. PREVIEW WEB (S22) / 4. BUILD PORTABLE (SINGLE EXE) / 5. CREATE INSTALLER (NSIS)');
    console.log('--action run|build|web|portable|installer bypasses the menu. Native: --no-sync --source <path> --runtime win-x64|win-arm64.');
    console.log('Installer: NSIS, Windows x64 Release, no bundled runtimes. Portable: one EXE including runtimes.');
    console.log('Build: --configuration Debug|Release (default Release). Web: --no-build --no-open --port <nomor> --desktop.');
    return;
  }
  const action = options.action || await chooseAction();
  if (action === 'exit') return;
  await execute(windowsCommand(action, options.forwarded));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { await main(process.argv.slice(2)); }
  catch (error) { console.error('[ERROR] ' + error.message); process.exitCode = 1; }
}
