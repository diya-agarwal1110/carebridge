import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';
import {defineConfig} from 'vite';

const rootDir = path.dirname(fileURLToPath(import.meta.url));

// Compare path components instead of globbing absolute Windows paths.
// Parentheses in the checkout name can otherwise defeat the output exclusion.
const outputDir = 'dist';
const ignoredTrees = new Set([
  outputDir, 'build', 'coverage', 'node_modules', '.git', '.vite', '.carebridge-data',
]);

function ignoreGeneratedFiles(file: string): boolean {
  const relative = path.relative(rootDir, path.resolve(rootDir, file));
  const [folder, child] = relative.split(path.sep);
  return ignoredTrees.has(folder) || (folder === 'public' && child === 'speech');
}

export default defineConfig(() => {
  return {
    root: rootDir,
    build: {outDir: outputDir},
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(rootDir, outputDir);
          const srcAssets = path.resolve(rootDir, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(rootDir, '.'),
      },
    },
    server: {
      fs: {deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.carebridge-data/**', '**/*.sqlite*']},
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {ignored: ignoreGeneratedFiles},
    },
  };
});
