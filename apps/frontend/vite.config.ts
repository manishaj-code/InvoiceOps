import { fileURLToPath, URL } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import { pdfjsAssets } from './pdfjs-assets.ts';

export default defineConfig(({ command }) => {
  // The shared .env says NODE_ENV=development for the backend. Vite would take
  // that as a request to bundle development React, so a build ignores it.
  if (command === 'build') process.env.VITE_USER_NODE_ENV = '';

  return {
    plugins: [react(), tailwindcss(), pdfjsAssets()],
    // The repo-root .env is shared; Vite only exposes VITE_-prefixed variables to the bundle.
    envDir: fileURLToPath(new URL('../..', import.meta.url)),
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
    build: {
      rolldownOptions: {
        output: {
          // The framework changes far less often than the app, so it is cached apart.
          codeSplitting: {
            groups: [
              { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
              { name: 'data', test: /node_modules[\\/](react-router|@tanstack)[\\/]/ },
            ],
          },
        },
      },
    },
    server: { port: 5173, strictPort: true },
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/test-setup.ts'],
      // Role queries over a whole screen are slow in jsdom on a busy machine.
      testTimeout: 30_000,
    },
  };
});
