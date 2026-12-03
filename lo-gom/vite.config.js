import { defineConfig } from 'vite';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Build facts shown in the editor's Status tab and recorded with play-test sessions.
const commit = (() => { try { return execSync('git rev-parse --short HEAD').toString().trim(); } catch { return 'local'; } })();
const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url)));

const projectDir = fileURLToPath(new URL('./', import.meta.url));

export default defineConfig({
  base: './',
  define: { __BUILD__: JSON.stringify({ version, commit, time: Date.now() }) },
  resolve: { dedupe: ['three', 'cannon-es'] },
  // Every asset stays a file: an Artifact page may not fetch data: URLs (see src/gltf-load.js).
  build: { assetsInlineLimit: 0 },
  server: {
    fs: {
      allow: [
        projectDir,
        fileURLToPath(new URL('../shared/impact/', import.meta.url)),
      ],
    },
  },
});
