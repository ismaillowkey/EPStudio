import fs from 'node:fs';
import path from 'node:path';
import { root, programRoot, parseOptions, syncSource, withLock, buildWeb, run, version, assertManaged, removeManaged } from './lib.mjs';
import { parseWindowsBuildOptions, windowsBuildSettings, findNsis, createInstaller } from './windows-build.mjs';

function androidTools() {
  const sdkCandidates = [process.env.EPSTUDIO_ANDROID_SDK, process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT,
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Android', 'Sdk'),
    'C:/Program Files (x86)/Android/android-sdk', 'C:/Android/android-sdk',
    process.env.HOME && path.join(process.env.HOME, 'Library', 'Android', 'sdk'),
    process.env.HOME && path.join(process.env.HOME, 'Android', 'Sdk')].filter(Boolean);
  const sdk = sdkCandidates.find(p => fs.existsSync(path.join(p, 'platform-tools')) && fs.existsSync(path.join(p, 'platforms', 'android-36')));
  if (!sdk) throw new Error('Android SDK/API 36 not found. Set EPSTUDIO_ANDROID_SDK.');
  const javaCandidates = [process.env.EPSTUDIO_JAVA_HOME, process.env.JAVA_HOME,
    'C:/Program Files/Android/openjdk/jdk-21.0.8', 'C:/Program Files (x86)/Android/openjdk/jdk-21.0.8'];
  for (const parent of ['C:/Program Files/Microsoft', 'C:/Program Files/Android/openjdk',
    'C:/Program Files (x86)/Android/openjdk', '/usr/lib/jvm', '/Library/Java/JavaVirtualMachines']) {
    if (fs.existsSync(parent)) for (const name of fs.readdirSync(parent)) {
      javaCandidates.push(path.join(parent, name), path.join(parent, name, 'Contents', 'Home'));
    }
  }
  const java = javaCandidates.filter(Boolean).find(p => {
    const release = path.join(p, 'release');
    return fs.existsSync(release) && /JAVA_VERSION="21[.\"]/.test(fs.readFileSync(release, 'utf8'));
  });
  if (!java) throw new Error('JDK 21 not found. Set EPSTUDIO_JAVA_HOME to your JDK 21 directory.');
  return ['-p:AndroidSdkDirectory=' + path.resolve(sdk), '-p:JavaSdkDirectory=' + path.resolve(java)];
}

function cleanStage(name) {
  const parent = assertManaged(path.join(root, 'build', 'publish'), root);
  const stage = path.join(parent, name);
  removeManaged(stage, parent);
  fs.mkdirSync(stage, { recursive: true });
  return stage;
}

function build(target, options) {
  if (target === 'ios' && process.platform !== 'darwin')
    throw new Error('iOS must be built on a Mac with Xcode. On the Mac, run node src/scripts/build.mjs ios [--simulator] [--source <path>|--no-sync].');
  if (target === 'windows' && process.platform !== 'win32') throw new Error('Windows builds must run on Windows.');
  if (options.run && target !== 'windows') throw new Error('--run is supported only for Windows.');
  if (options.simulator && target !== 'ios') throw new Error('--simulator is supported only for iOS.');
  const windows = target === 'windows' ? windowsBuildSettings(options) : null;
  const nsis = windows?.installer ? findNsis() : null;
  const configuration = options.configuration || (target === 'android' ? 'Debug' : 'Release');
  const defaultReleaseKey = target === 'android' && configuration === 'Release' && !fs.existsSync(path.join(programRoot, 'signing.local.props'));
  if (defaultReleaseKey)
    console.log('[INFO] Release APK memakai debug key bawaan untuk tes lokal. Isi signing.local.props untuk signing distribusi.');
  const tools = target === 'android' ? androidTools() : [];
  if (options.sync) syncSource(options.source || undefined);
  buildWeb();
  if (target === 'web') return;
  const appVersion = version();
  const project = path.join(programRoot, 'wrapper', 'EPStudio.App', 'EPStudio.App.csproj');
  const framework = { windows: 'net10.0-windows10.0.19041.0', android: 'net10.0-android', ios: 'net10.0-ios' }[target];
  const runtime = options.runtime || (target === 'windows' ? 'win-x64' : target === 'android' ? 'android-arm64'
    : options.simulator ? (process.arch === 'arm64' ? 'iossimulator-arm64' : 'iossimulator-x64') : 'ios-arm64');
  const allowed = { windows: ['win-x64', 'win-arm64'], android: ['android-arm64', 'android-x64', 'android-arm'],
    ios: options.simulator ? ['iossimulator-arm64', 'iossimulator-x64'] : ['ios-arm64'] };
  if (!allowed[target].includes(runtime)) throw new Error('Unsupported runtime for ' + target + ': ' + runtime);
  const stage = cleanStage(target + '-' + runtime + '-' + configuration + (windows ? '-' + windows.mode : ''));
  const args = ['publish', project, '-f', framework, '-p:TargetFrameworks=' + framework,
    '-c', configuration, '-r', runtime, '-o', stage, '--nologo', '-v:minimal', ...tools];
  if (windows) args.push(...windows.properties);
  if (target === 'android') args.push('-p:AndroidPackageFormats=apk', '-p:AndroidUseSharedRuntime=false', '-p:EmbedAssembliesIntoApk=true');
  if (defaultReleaseKey) args.push('-p:AndroidKeyStore=false');
  if (target === 'ios') args.push(options.simulator ? '-p:EnableCodeSigning=false' : '-p:ArchiveOnBuild=true',
    '-p:BuildIpa=' + !options.simulator);
  console.log('[BUILD] EPStudio v' + appVersion + ' / ' + target + ' / ' + configuration + ' / ' + runtime);
  run('dotnet', args, { cwd: programRoot });
  if (target === 'android') {
    const signed = fs.readdirSync(stage).find(name => /-signed\.apk$/i.test(name));
    if (!signed) throw new Error('Build produced no signed APK in ' + stage);
    const output = assertManaged(path.join(root, 'output', 'android'), root);
    fs.mkdirSync(output, { recursive: true });
    const apk = path.join(output, 'EPStudio_v' + appVersion + '_' + runtime + '_' + configuration + '.apk');
    fs.copyFileSync(path.join(stage, signed), apk);
    console.log('[OK] ' + apk);
    if (configuration === 'Debug') console.log('[INFO] Debug-signed APK for device testing, not a Play Store release.');
    if (defaultReleaseKey) console.log('[INFO] Konfigurasi Release, ditandatangani debug key untuk tes lokal. Distribusi memerlukan signing.local.props dengan release key sendiri.');
  } else {
    const output = assertManaged(path.join(root, 'output', target,
      'EPStudio_v' + appVersion + '_' + runtime + '_' + configuration + (windows ? '_' + windows.mode : '')), root);
    fs.mkdirSync(output, { recursive: true });
    // Copy publish output into the versioned artifact folder, keeping scripts/source separate.
    const { mirror } = imported;
    if (windows?.portable) {
      const executable = path.join(stage, 'EPStudio.App.exe');
      if (!fs.existsSync(executable)) throw new Error('Portable build produced no executable.');
      // Verify the publish consists of a single distributable, not a folder requiring sidecar content.
      const sidecars = fs.readdirSync(stage).filter(name => name !== 'EPStudio.App.exe');
      if (sidecars.length) throw new Error('Portable publish still requires sidecar files: ' + sidecars.join(', '));
      mirror(stage, output, output);
    } else mirror(stage, output, output);
    console.log('[OK] ' + output);
    if (windows?.installer) createInstaller(output, appVersion, nsis);
    if (options.run) return { executable: path.join(output, 'EPStudio.App.exe'), directory: output };
  }
}

import * as imported from './lib.mjs';
try {
  const target = process.argv[2]?.toLowerCase();
  if (!['windows', 'android', 'ios', 'web'].includes(target))
    throw new Error('Usage: node src/scripts/build.mjs windows|android|ios|web [--source <path>] [--no-sync] [--configuration Debug|Release] [--runtime <rid>] [--simulator] [--run] [--portable|--installer (Windows)]');
  const options = target === 'windows' ? parseWindowsBuildOptions(process.argv.slice(3)) : parseOptions(process.argv.slice(3));
  const launch = withLock(() => build(target, options));
  if (launch) run(launch.executable, [], { cwd: launch.directory });
} catch (error) {
  console.error('[ERROR] ' + error.message);
  process.exitCode = 1;
}
