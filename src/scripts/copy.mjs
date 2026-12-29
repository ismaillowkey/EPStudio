import { parseOptions, syncSource, withLock } from './lib.mjs';

try {
  const options = parseOptions(process.argv.slice(2));
  withLock(() => syncSource(options.source || undefined, undefined, true));
} catch (error) {
  console.error('[ERROR] ' + error.message);
  process.exitCode = 1;
}
