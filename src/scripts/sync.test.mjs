import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { root, syncSource, removeManaged, assertManaged, prepareHtml, parseOptions } from './lib.mjs';

function fixture(t) {
  const parent = path.join(root, 'build', 'test-fixtures');
  fs.mkdirSync(parent, { recursive: true });
  const directory = fs.mkdtempSync(path.join(parent, 'sync-'));
  t.after(() => removeManaged(directory, parent));
  const upstream = path.join(directory, 'upstream');
  const workspace = path.join(directory, 'wrapper');
  fs.mkdirSync(workspace);
  for (const [name, contents] of Object.entries({
    'frontend/package.json': '{}', 'frontend/package-lock.json': '{}',
    'frontend/index.html': '<html><head></head></html>', 'part-lib/index.ts': 'export {};'
  })) {
    fs.mkdirSync(path.dirname(path.join(upstream, name)), { recursive: true });
    fs.writeFileSync(path.join(upstream, name), contents);
  }
  return { upstream, workspace, directory };
}

test('sync updates and removes upstream files, preserving wrapper and cached dependencies', t => {
  const { upstream, workspace } = fixture(t);
  fs.writeFileSync(path.join(workspace, 'wrapper.txt'), 'native code');
  fs.mkdirSync(path.join(workspace, 'output', 'android'), { recursive: true });
  fs.writeFileSync(path.join(workspace, 'output', 'android', 'existing.apk'), 'keep existing output');
  fs.writeFileSync(path.join(upstream, 'old.ts'), 'old');
  const copied = syncSource(upstream, workspace);
  assert.equal(copied, path.join(workspace, 'src', 'source', 'EPStudio'));
  const modules = path.join(copied, 'frontend', 'node_modules');
  fs.mkdirSync(modules, { recursive: true });
  fs.writeFileSync(path.join(modules, 'cached.txt'), 'installed');
  fs.unlinkSync(path.join(upstream, 'old.ts'));
  fs.writeFileSync(path.join(upstream, 'new.ts'), 'new');
  const originalIndex = fs.readFileSync(path.join(upstream, 'frontend', 'index.html'));
  syncSource(upstream, workspace);
  assert.equal(fs.existsSync(path.join(copied, 'old.ts')), false);
  assert.equal(fs.readFileSync(path.join(copied, 'new.ts'), 'utf8'), 'new');
  assert.equal(fs.readFileSync(path.join(workspace, 'wrapper.txt'), 'utf8'), 'native code');
  assert.equal(fs.readFileSync(path.join(workspace, 'output', 'android', 'existing.apk'), 'utf8'), 'keep existing output');
  assert.equal(fs.readFileSync(path.join(modules, 'cached.txt'), 'utf8'), 'installed');
  assert.deepEqual(fs.readFileSync(path.join(upstream, 'frontend', 'index.html')), originalIndex);
});

test('full synchronization copies generated folders and removes destination-only files', t => {
  const { upstream, workspace } = fixture(t);
  const modules = path.join(upstream, 'frontend', 'node_modules');
  const dist = path.join(upstream, 'frontend', 'dist');
  fs.mkdirSync(modules);
  fs.mkdirSync(dist);
  fs.writeFileSync(path.join(modules, 'dependency.js'), 'upstream dependency');
  fs.writeFileSync(path.join(dist, 'bundle.js'), 'upstream build');
  const copied = syncSource(upstream, workspace, true);
  assert.equal(fs.readFileSync(path.join(copied, 'frontend', 'node_modules', 'dependency.js'), 'utf8'), 'upstream dependency');
  assert.equal(fs.readFileSync(path.join(copied, 'frontend', 'dist', 'bundle.js'), 'utf8'), 'upstream build');
  fs.writeFileSync(path.join(copied, 'frontend', 'dist', 'old.js'), 'destination only');
  fs.writeFileSync(path.join(copied, 'frontend', 'node_modules', 'local.txt'), 'destination only');
  syncSource(upstream, workspace, true);
  assert.equal(fs.existsSync(path.join(copied, 'frontend', 'dist', 'old.js')), false);
  assert.equal(fs.existsSync(path.join(copied, 'frontend', 'node_modules', 'local.txt')), false);
  assert.equal(fs.readFileSync(path.join(upstream, 'frontend', 'dist', 'bundle.js'), 'utf8'), 'upstream build');
});

test('an incomplete source fails before deleting previously copied content', t => {
  const { upstream, workspace } = fixture(t);
  const copied = syncSource(upstream, workspace);
  fs.writeFileSync(path.join(copied, 'keep.txt'), 'keep');
  fs.unlinkSync(path.join(upstream, 'frontend', 'package-lock.json'));
  assert.throws(() => syncSource(upstream, workspace), /Incomplete/);
  assert.equal(fs.readFileSync(path.join(copied, 'keep.txt'), 'utf8'), 'keep');
});

test('overlapping source and destination are rejected', t => {
  const { workspace } = fixture(t);
  assert.throws(() => syncSource(workspace, workspace), /must not overlap/);
});

test('recursive removal cannot escape the managed directory or remove its root', t => {
  const { workspace, upstream } = fixture(t);
  assert.throws(() => removeManaged(upstream, workspace), /outside/);
  assert.throws(() => removeManaged(workspace, workspace), /root itself/);
  assert.equal(fs.existsSync(upstream), true);
});

test('destination junctions cannot redirect synchronization into another folder', t => {
  const { upstream, workspace, directory } = fixture(t);
  const outside = path.join(directory, 'outside');
  fs.mkdirSync(outside);
  fs.mkdirSync(path.join(workspace, 'src'));
  fs.symlinkSync(outside, path.join(workspace, 'src', 'source'), process.platform === 'win32' ? 'junction' : 'dir');
  assert.throws(() => syncSource(upstream, workspace), /Symlinks\/junctions/);
  assert.deepEqual(fs.readdirSync(outside), []);
  fs.unlinkSync(path.join(workspace, 'src', 'source'));
});

test('a dangling symlink is rejected before writing', t => {
  const { workspace, directory } = fixture(t);
  const link = path.join(workspace, 'link');
  fs.symlinkSync(path.join(directory, 'absent'), link, process.platform === 'win32' ? 'junction' : 'dir');
  assert.throws(() => assertManaged(path.join(link, 'file'), workspace), /Symlinks\/junctions/);
  fs.unlinkSync(link);
});

test('host injection preserves CSP and runs before the frontend module', () => {
  const html = '<head><meta http-equiv="Content-Security-Policy" content="script-src \'self\'"><script type="module" src="./assets/app.js"></script></head>';
  const output = prepareHtml(html);
  assert.ok(output.includes('content="script-src \'self\'"'));
  // Module scripts defer; the ordinary external adapter executes during parsing.
  assert.ok(output.includes('<script src="./epstudio-host.js"></script>'));
  assert.throws(() => prepareHtml(output), /already exists/);
  assert.throws(() => prepareHtml('<body></body>'), /no <\/head>/);
});

test('script options reject misspelled configuration and missing source values', () => {
  assert.equal(parseOptions(['--no-sync']).sync, false);
  assert.throws(() => parseOptions(['--configuration', 'debug']), /Debug or Release/);
  assert.throws(() => parseOptions(['--source']), /Missing value/);
});
