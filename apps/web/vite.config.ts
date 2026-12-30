import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      // Consume shared UI source directly so no separate @ai-brdr/ui build is required in dev.
      '@ai-brdr/ui': fileURLToPath(new URL('../../packages/ui/src/index.ts', import.meta.url)),
    },
  },
  server: {
    // Explicit IPv4 bind avoids IPv6-only localhost resolution differences on Windows.
    host: '127.0.0.1',
    // Vite 8 host protection: allow local names plus the optional aibrdr.test alias.
    allowedHosts: ['localhost', '127.0.0.1', 'aibrdr.test'],
    // Matches the server's default CORS_ORIGINS allowlist.
    port: 5173,
    strictPort: true,
  },
  preview: {
    port: 4173,
  },
});
