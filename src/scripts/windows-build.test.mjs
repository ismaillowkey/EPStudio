import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { removeManaged, programRoot } from './lib.mjs';
import { windowsBuildSettings, parseWindowsBuildOptions, installerManifest, nsisQuote } from './windows-build.mjs';

test('normal and installer publishes omit both runtimes and single-file deployment', () => {
  for (const args of [[], ['--installer']]) {
    const settings = windowsBuildSettings(parseWindowsBuildOptions(args));
    assert.equal(settings.configuration, 'Release');
    assert.equal(settings.runtime, 'win-x64');
    assert.equal(settings.mode, 'FrameworkDependent');
    assert.ok(settings.properties.includes('-p:SelfContained=false'));
    assert.ok(settings.properties.includes('-p:WindowsAppSDKSelfContained=false'));
    assert.ok(settings.properties.includes('-p:PublishSingleFile=false'));
  }
});

test('portable publishes bundle dependencies and enable WinUI extraction initialization', () => {
  const settings = windowsBuildSettings(parseWindowsBuildOptions(['--portable']));
  assert.equal(settings.mode, 'Portable');
  for (const property of ['SelfContained', 'WindowsAppSDKSelfContained', 'PublishSingleFile',
    'EnableMsixTooling', 'IncludeAllContentForSelfExtract', 'WindowsAppSdkUndockedRegFreeWinRTInitialize'])
    assert.ok(settings.properties.includes('-p:' + property + '=true'));
});

test('incompatible deployment flags fail before starting a build', () => {
  assert.throws(() => parseWindowsBuildOptions(['--portable', '--installer']), /one Windows deployment/);
  assert.throws(() => parseWindowsBuildOptions(['--installer', '--installer']), /one Windows deployment/);
  assert.throws(() => windowsBuildSettings(parseWindowsBuildOptions(['--portable', '--run'])), /cannot launch/);
  assert.throws(() => windowsBuildSettings(parseWindowsBuildOptions(['--installer', '--runtime', 'win-arm64'])), /x64 Release/);
  assert.throws(() => windowsBuildSettings(parseWindowsBuildOptions(['--installer', '--configuration', 'Debug'])), /x64 Release/);
});

test('installer includes nested files while uninstalling only files owned by the package', () => {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'epstudio-nsis-'));
  try {
    fs.writeFileSync(path.join(fixture, 'EPStudio.App.exe'), 'test executable');
    fs.mkdirSync(path.join(fixture, 'wwwroot', 'assets'), { recursive: true });
    fs.writeFileSync(path.join(fixture, 'wwwroot', 'assets', 'image $1.png'), 'test image');
    const manifest = installerManifest(fixture);
    assert.ok(manifest.install.includes('SetOutPath "$INSTDIR\\wwwroot\\assets"'));
    assert.ok(manifest.uninstall.includes('Delete "$INSTDIR\\wwwroot\\assets\\image $$1.png"'));
    assert.ok(manifest.uninstall.indexOf('RMDir "$INSTDIR\\wwwroot\\assets"') < manifest.uninstall.indexOf('RMDir "$INSTDIR\\wwwroot"'));
    assert.equal(/RMDir\s+\/r/i.test(manifest.uninstall), false);
    assert.equal(manifest.uninstall.includes('user-data'), false);
    assert.ok(manifest.sizeKb > 0);
    const script = fs.readFileSync(path.join(programRoot, 'installer', 'windows', 'EPStudio.nsi'), 'utf8');
    assert.ok(script.includes('$SMPROGRAMS\\Ismail Lowkey\\EP Studio\\EP Studio.lnk'));
    assert.equal(/RMDir\s+\/r/i.test(script), false);
    assert.equal(script.includes('MUI_FINISHPAGE_RUN'), false);
  } finally { removeManaged(fixture, os.tmpdir()); }
});

test('NSIS values preserve literal dollars and quotes and reject extra script lines', () => {
  assert.equal(nsisQuote('a$b'), '"a$$b"');
  assert.equal(nsisQuote('a"b'), '"a$\\"b"');
  assert.throws(() => nsisQuote('bad\nSection'), /Invalid character/);
});
