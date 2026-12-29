import fs from 'node:fs';
import path from 'node:path';
import { root, programRoot, parseOptions, assertManaged, run } from './lib.mjs';

export function parseWindowsBuildOptions(args) {
  const modes = args.filter(arg => arg === '--portable' || arg === '--installer');
  if (modes.length > 1) throw new Error('Choose only one Windows deployment mode.');
  return { ...parseOptions(args.filter(arg => !modes.includes(arg))),
    portable: modes.includes('--portable'), installer: modes.includes('--installer') };
}

export function windowsBuildSettings(options) {
  const portable = Boolean(options.portable);
  const installer = Boolean(options.installer);
  if (portable && installer) throw new Error('Portable and installer modes are mutually exclusive.');
  if (options.run && (portable || installer)) throw new Error('Deployment builds cannot launch the application.');
  if (options.simulator) throw new Error('--simulator is not supported on Windows.');
  const configuration = options.configuration || 'Release';
  const runtime = options.runtime || 'win-x64';
  if (!['win-x64', 'win-arm64'].includes(runtime)) throw new Error('Unsupported Windows runtime: ' + runtime);
  if (installer && (runtime !== 'win-x64' || configuration !== 'Release'))
    throw new Error('The NSIS installer uses Windows x64 Release.');
  const mode = portable ? 'Portable' : 'FrameworkDependent';
  const properties = ['-p:SelfContained=' + portable, '-p:WindowsAppSDKSelfContained=' + portable,
    '-p:PublishSingleFile=' + portable];
  if (portable) properties.push('-p:IncludeAllContentForSelfExtract=true', '-p:EnableMsixTooling=true',
    '-p:WindowsAppSdkUndockedRegFreeWinRTInitialize=true', '-p:EnableCompressionInSingleFile=true',
    '-p:DebugType=embedded', '-p:DebugSymbols=false');
  return { configuration, runtime, mode, properties, portable, installer };
}

export function findNsis() {
  const candidates = [process.env.EPSTUDIO_NSIS,
    process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'NSIS', 'makensis.exe'),
    process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'NSIS', 'makensis.exe'),
    ...(process.env.PATH || '').split(path.delimiter).filter(Boolean).map(dir => path.join(dir, 'makensis.exe'))];
  const compiler = candidates.filter(Boolean).find(file => fs.existsSync(file) && fs.statSync(file).isFile());
  if (!compiler) throw new Error('NSIS was not found. Install NSIS or set EPSTUDIO_NSIS to makensis.exe.');
  return compiler;
}

export function nsisQuote(value) {
  if (/[\r\n\0]/.test(value)) throw new Error('Invalid character in installer metadata.');
  return '"' + value.replaceAll('$', () => '$$').replaceAll('"', () => '$\\"') + '"';
}

export function installerManifest(publishDirectory) {
  const files = [];
  const directories = [];
  function walk(directory, relative = '') {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (entry.isSymbolicLink()) throw new Error('Installer input contains a symlink/junction.');
      const item = path.join(directory, entry.name);
      const target = path.join(relative, entry.name);
      if (entry.isDirectory()) { directories.push(target); walk(item, target); }
      else if (entry.isFile()) files.push({ source: item, relative: target, size: fs.statSync(item).size });
      else throw new Error('Unsupported installer input: ' + item);
    }
  }
  walk(publishDirectory);
  if (!files.some(file => file.relative === 'EPStudio.App.exe')) throw new Error('Published EPStudio.App.exe not found.');
  const install = [];
  let previousDirectory;
  for (const file of files) {
    const directory = path.dirname(file.relative);
    if (directory !== previousDirectory) {
      install.push('SetOutPath "$INSTDIR' + (directory === '.' ? '' : '\\' + nsisQuote(directory.replaceAll(path.sep, '\\')).slice(1, -1)) + '"');
      previousDirectory = directory;
    }
    install.push('File ' + nsisQuote(file.source));
  }
  const uninstall = files.map(file => 'Delete "$INSTDIR\\' + nsisQuote(file.relative.replaceAll(path.sep, '\\')).slice(1, -1) + '"');
  for (const directory of directories.sort((a, b) => b.split(path.sep).length - a.split(path.sep).length))
    uninstall.push('RMDir "$INSTDIR\\' + nsisQuote(directory.replaceAll(path.sep, '\\')).slice(1, -1) + '"');
  return { install: install.join('\n') + '\n', uninstall: uninstall.join('\n') + '\n',
    sizeKb: Math.max(1, Math.ceil(files.reduce((sum, file) => sum + file.size, 0) / 1024)) };
}

export function createInstaller(publishDirectory, appVersion, compiler = findNsis()) {
  const directory = assertManaged(path.join(root, 'build', 'installer', 'windows-x64'), root);
  const output = assertManaged(path.join(root, 'output', 'windows', 'installer'), root);
  fs.mkdirSync(directory, { recursive: true });
  fs.mkdirSync(output, { recursive: true });
  const setup = path.join(output, 'EPStudio_v' + appVersion + '_win-x64_Setup.exe');
  const manifest = installerManifest(publishDirectory);
  const install = path.join(directory, 'install-files.nsh');
  const uninstall = path.join(directory, 'uninstall-files.nsh');
  fs.writeFileSync(install, manifest.install);
  fs.writeFileSync(uninstall, manifest.uninstall);
  const configuration = path.join(directory, 'config.nsh');
  fs.writeFileSync(configuration, [
    '!define APP_VERSION ' + nsisQuote(appVersion),
    '!define SETUP_FILE ' + nsisQuote(setup),
    '!define INSTALL_FILES ' + nsisQuote(install),
    '!define UNINSTALL_FILES ' + nsisQuote(uninstall),
    '!define INSTALL_SIZE_KB ' + manifest.sizeKb
  ].join('\n') + '\n');
  run(compiler, ['/NOCD', '/V3', '/WX', '/DCONFIG_FILE=' + configuration,
    path.join(programRoot, 'installer', 'windows', 'EPStudio.nsi')], { cwd: programRoot });
  if (!fs.existsSync(setup)) throw new Error('NSIS did not produce the installer.');
  console.log('[INSTALLER] ' + setup);
  return setup;
}
