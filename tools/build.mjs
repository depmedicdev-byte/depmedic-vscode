// Build the VS Code extension:
//   1. Bundle ci-doctor for the Node-based VS Code extension host (CJS).
//   2. Bundle src/extension.js -> out/extension.js (CJS, target node16).
//
// We use the same node:fs / node:path stub trick the worker uses so the
// engine works without filesystem access (we only call auditWorkflow).
import { build } from 'esbuild';
import path from 'node:path';
import fs from 'node:fs';

const ROOT = path.resolve('.');
const OUT_DIR = path.join(ROOT, 'out');
fs.mkdirSync(OUT_DIR, { recursive: true });

const ciDoctorEntry = path.resolve('../ci-doctor/src/index.js');
if (!fs.existsSync(ciDoctorEntry)) throw new Error('ci-doctor not found at ' + ciDoctorEntry);

await build({
  entryPoints: [ciDoctorEntry],
  outfile: path.join('src', 'ci-doctor-bundled.js'),
  bundle: true,
  format: 'cjs',
  platform: 'node',
  target: 'node16',
  minify: true,
  define: { 'process.env.NODE_ENV': '"production"' },
});

await build({
  entryPoints: ['src/extension.js'],
  outfile: 'out/extension.js',
  bundle: true,
  format: 'cjs',
  platform: 'node',
  target: 'node16',
  external: ['vscode'],
  minify: false,
  sourcemap: false,
});

console.log('built out/extension.js + src/ci-doctor-bundled.js');
