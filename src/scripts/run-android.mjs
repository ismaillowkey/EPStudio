import { parseRunOptions, runAndroid } from './android-run.mjs';

try {
  const options = parseRunOptions(process.argv.slice(2));
  if (options.help) {
    console.log('runapp_or_build_apk.bat [--list] [--serial <ADB serial> | --avd <AVD name>]');
    console.log('  [--source <path>] [--no-sync] [--configuration Debug|Release]');
    console.log('  [--runtime android-arm64|android-x64|android-arm] [--timeout 10..900] [--headless]');
    console.log('Tanpa pilihan target, tampilkan menu perangkat ADB dan emulator. Default: Debug, timeout boot 300 detik.');
  } else await runAndroid(options);
} catch (error) {
  console.error('[ERROR] ' + error.message);
  process.exitCode = 1;
}
