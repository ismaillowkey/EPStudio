import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

export const programRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const root = path.dirname(programRoot);
const excluded = new Set(['node_modules', 'dist', 'bin', 'obj', '.git']);

export function inside(parent, child) {
  const relative = path.relative(path.resolve(parent), path.resolve(child));
  return relative === '' || (!relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative));
}

// Refuse junctions/symlinks before any write or recursive removal.
export function assertManaged(target, managedRoot) {
  const full = path.resolve(target);
  if (!inside(managedRoot, full)) throw new Error('Path is outside its managed directory: ' + full);
  const parsed = path.parse(full);
  let current = parsed.root;
  for (const segment of full.slice(parsed.root.length).split(path.sep).filter(Boolean)) {
    current = path.join(current, segment);
    try {
      if (fs.lstatSync(current).isSymbolicLink())
        throw new Error('Symlinks/junctions are not allowed in managed paths: ' + current);
    } catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  return full;
}

export function removeManaged(target, managedRoot) {
  assertManaged(target, managedRoot);
  if (path.resolve(target) === path.resolve(managedRoot))
    throw new Error('Refusing to remove the managed root itself: ' + target);
  fs.rmSync(target, { recursive: true, force: true });
}

function validateTree(directory, includeGenerated = false) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (!includeGenerated && excluded.has(entry.name.toLowerCase())) continue;
    const item = path.join(directory, entry.name);
    if (entry.isSymbolicLink()) throw new Error('Source contains a symlink/junction: ' + item);
    if (entry.isDirectory()) validateTree(item, includeGenerated);
    else if (!entry.isFile()) throw new Error('Unsupported source entry: ' + item);
  }
}

export function mirror(source, destination, managedRoot, ignoreGenerated = false) {
  assertManaged(destination, managedRoot);
  fs.mkdirSync(destination, { recursive: true });
  const entries = fs.readdirSync(source, { withFileTypes: true });
  const wanted = new Set(entries.filter(e => !ignoreGenerated || !excluded.has(e.name.toLowerCase())).map(e => e.name));
  for (const existing of fs.readdirSync(destination)) {
    if (ignoreGenerated && excluded.has(existing.toLowerCase())) continue;
    if (!wanted.has(existing)) removeManaged(path.join(destination, existing), managedRoot);
  }
  let copied = 0;
  for (const entry of entries) {
    if (ignoreGenerated && excluded.has(entry.name.toLowerCase())) continue;
    const from = path.join(source, entry.name);
    const to = assertManaged(path.join(destination, entry.name), managedRoot);
    if (entry.isSymbolicLink()) throw new Error('Source contains a symlink/junction: ' + from);
    if (fs.existsSync(to) && fs.statSync(to).isDirectory() !== entry.isDirectory()) removeManaged(to, managedRoot);
    if (entry.isDirectory()) copied += mirror(from, to, managedRoot, ignoreGenerated);
    else {
      const contents = fs.readFileSync(from);
      if (!fs.existsSync(to) || !contents.equals(fs.readFileSync(to))) {
        fs.writeFileSync(to, contents);
        copied++;
      }
    }
  }
  return copied;
}

export function defaultSource(workspace = root) {
  return process.env.EPSTUDIO_SOURCE
    ? path.resolve(workspace, process.env.EPSTUDIO_SOURCE)
    : path.resolve(workspace, '..', 'MPSPneumaticSimulator', 'src', 'EPStudio');
}

export function syncSource(source, workspace = root, includeGenerated = false) {
  source = path.resolve(workspace, source || defaultSource(workspace));
  if (!fs.existsSync(source)) throw new Error('EPStudio source not found: ' + source + '\nUse --source <path> or EPSTUDIO_SOURCE.');
  const actualSource = fs.realpathSync(source);
  const actualWorkspace = fs.realpathSync(workspace);
  if (inside(actualSource, actualWorkspace) || inside(actualWorkspace, actualSource))
    throw new Error('Source and wrapper workspace must not overlap.');
  for (const required of ['frontend/package.json', 'frontend/package-lock.json', 'frontend/index.html', 'part-lib/index.ts'])
    if (!fs.existsSync(path.join(source, required))) throw new Error('Incomplete EPStudio source: ' + required);
  validateTree(source, includeGenerated);
  const destination = path.join(workspace, 'src', 'source', 'EPStudio');
  assertManaged(destination, workspace);
  const copied = mirror(source, destination, destination, !includeGenerated);
  console.log('[COPY] ' + source + '\n    -> ' + destination + '\n[COPY] ' + copied + ' file(s) updated; '
    + (includeGenerated ? 'all files and folders synchronized.' : 'generated dependencies/builds skipped.'));
  return destination;
}

export function withLock(action, workspace = root) {
  const directory = assertManaged(path.join(workspace, 'build'), workspace);
  fs.mkdirSync(directory, { recursive: true });
  const lock = path.join(directory, '.workspace.lock');
  try {
    if (fs.existsSync(lock)) {
      const pid = Number(fs.readFileSync(lock, 'utf8'));
      if (!Number.isInteger(pid) || pid <= 0) throw new Error('Invalid workspace lock: ' + lock);
      try { process.kill(pid, 0); throw new Error('Another copy/build is running (PID ' + pid + ').'); }
      catch (error) { if (error.code !== 'ESRCH') throw error; }
      fs.unlinkSync(lock);
    }
    fs.writeFileSync(lock, String(process.pid), { flag: 'wx' });
  } catch (error) { throw new Error('Cannot acquire copy/build lock: ' + error.message); }
  try { return action(); }
  finally { fs.unlinkSync(lock); }
}

export function run(command, args, options = {}) {
  const result = spawnSync(command, args, { stdio: 'inherit', windowsHide: true, ...options });
  if (result.error) throw new Error(command + ': ' + result.error.message);
  if (result.status !== 0) throw new Error(command + ' failed (exit ' + result.status + ').');
}

export function npm(args, cwd) {
  if (process.platform !== 'win32') return run('npm', args, { cwd });
  // Invoke npm's JS entry point directly: no cmd shell quoting of paths/arguments.
  const cli = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');
  if (!fs.existsSync(cli)) throw new Error('npm CLI not found beside Node: ' + cli);
  run(process.execPath, [cli, ...args], { cwd });
}

export function version(workspace = root) {
  const text = fs.readFileSync(path.join(workspace, 'src', 'version.props'), 'utf8');
  const value = text.match(/<Version>(\d+\.\d+\.\d+)<\/Version>/)?.[1];
  if (!value) throw new Error('version.props must contain Version x.y.z.');
  return value;
}

export function prepareHtml(html) {
  if (!/<\/head>/i.test(html)) throw new Error('Built frontend index.html has no </head>.');
  if (/epstudio-host\.js/.test(html)) throw new Error('Host adapter already exists in upstream build.');
  return html.replace(/<\/head>/i, '    <script src="./epstudio-host.js"></script>\n  </head>');
}

export function buildWeb() {
  const frontend = assertManaged(path.join(programRoot, 'source', 'EPStudio', 'frontend'), root);
  assertManaged(path.join(frontend, 'node_modules'), root);
  if (!fs.existsSync(path.join(frontend, 'package-lock.json')))
    throw new Error('Copied frontend not found. Run copy.bat, or omit --no-sync.');
  const fingerprint = createHash('sha256')
    .update(process.platform + '/' + process.arch + '/' + process.versions.node)
    .update(fs.readFileSync(path.join(frontend, 'package.json')))
    .update(fs.readFileSync(path.join(frontend, 'package-lock.json'))).digest('hex');
  const stamp = path.join(frontend, 'node_modules', '.epstudio-dependencies.sha256');
  if (!fs.existsSync(stamp) || fs.readFileSync(stamp, 'utf8') !== fingerprint) {
    npm(['ci', '--no-audit', '--no-fund'], frontend);
    fs.writeFileSync(stamp, fingerprint);
  }
  npm(['run', 'build'], frontend);
  const web = assertManaged(path.join(root, 'build', 'web'), root);
  const dist = path.join(frontend, 'dist');
  if (!fs.existsSync(path.join(dist, 'index.html'))) throw new Error('Frontend build did not produce dist/index.html.');
  const browserOutput = assertManaged(path.join(root, 'output', 'web'), root);
  mirror(dist, browserOutput, browserOutput);
  console.log('[WEB] Browser output: ' + browserOutput);
  mirror(dist, web, web);
  fs.copyFileSync(path.join(programRoot, 'wrapper', 'components', 'web', 'epstudio-host.js'), path.join(web, 'epstudio-host.js'));
  fs.writeFileSync(path.join(web, 'index.html'), prepareHtml(fs.readFileSync(path.join(dist, 'index.html'), 'utf8')));
  console.log('[WEB] MAUI assets prepared: ' + web);
}

export function parseOptions(args) {
  const options = { sync: true, configuration: null, source: null, run: false, simulator: false, runtime: null };
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--no-sync') options.sync = false;
    else if (arg === '--run') options.run = true;
    else if (arg === '--simulator') options.simulator = true;
    else if (['--source', '--configuration', '--runtime'].includes(arg)) {
      if (!args[i + 1] || args[i + 1].startsWith('--')) throw new Error('Missing value for ' + arg);
      options[arg.slice(2)] = args[++i];
    } else throw new Error('Unknown option: ' + arg);
  }
  if (options.configuration && !['Debug', 'Release'].includes(options.configuration))
    throw new Error('--configuration must be Debug or Release.');
  return options;
}
