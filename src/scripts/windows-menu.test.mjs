import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { root } from './lib.mjs';
import { windowsMenuAction, parseWindowsArgs, windowsCommand } from './windows-menu.mjs';

test('Windows menu offers run, build, web, and cancellation separately', () => {
  assert.equal(windowsMenuAction('1'), 'run');
  assert.equal(windowsMenuAction('2'), 'build');
  assert.equal(windowsMenuAction('3'), 'web');
  assert.equal(windowsMenuAction('0'), 'exit');
  assert.equal(windowsMenuAction('4'), null);
});

test('build defaults to Release and cannot accidentally launch the application', () => {
  const plan = windowsCommand('build', []);
  assert.equal(plan.args[0], path.join(root, 'src', 'scripts', 'build.mjs'));
  assert.deepEqual(plan.args.slice(1), ['windows', '--configuration', 'Release']);
  assert.equal(plan.args.includes('--run'), false);
});

test('run uses Debug and preserves spaced source paths as a single argument', () => {
  const plan = windowsCommand('run', ['--source', 'D:/MPS source/EPStudio', '--no-sync']);
  assert.deepEqual(plan.args.slice(1), ['windows', '--configuration', 'Debug', '--run', '--no-sync', '--source', 'D:/MPS source/EPStudio']);
  assert.throws(() => windowsCommand('run', ['--configuration', 'Release']), /RUN DEBUG/);
});

test('invalid native runtime and contradictory action flags fail before launching a process', () => {
  assert.throws(() => windowsCommand('build', ['--runtime', 'android-arm64']), /Runtime Windows/);
  assert.throws(() => windowsCommand('build', ['--run']), /--action/);
  assert.throws(() => parseWindowsArgs(['--action', 'invalid']), /run, build, atau web/);
  assert.throws(() => parseWindowsArgs(['--action', 'run', '--action', 'build']), /sekali/);
});

test('preview opens the C# host with its own flags intact', () => {
  const options = parseWindowsArgs(['--action', 'web', '--no-build', '--no-open', '--port', '4175']);
  const plan = windowsCommand(options.action, options.forwarded);
  assert.equal(plan.command, 'dotnet');
  assert.equal(plan.cwd, path.join(root, 'src'));
  assert.equal(plan.args[2], path.join(root, 'src', 'tools', 'WebPreview', 'WebPreview.csproj'));
  assert.ok(plan.args[2].endsWith('tools\\WebPreview\\WebPreview.csproj') || plan.args[2].endsWith('tools/WebPreview/WebPreview.csproj'));
  assert.deepEqual(plan.args.slice(-5), ['--', '--no-build', '--no-open', '--port', '4175']);
});

test('web source paths remain relative to workspace despite the SDK working directory in src', () => {
  const plan = windowsCommand('web', ['--source', '../MPSPneumaticSimulator/src/EPStudio']);
  assert.equal(plan.args.at(-1), path.resolve(root, '..', 'MPSPneumaticSimulator', 'src', 'EPStudio'));
});
