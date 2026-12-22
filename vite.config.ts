import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vitest/config';

// Production pages may only talk to the two chess sites. This backs up the privacy promise in the README.
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "worker-src 'self' blob:",
  "connect-src 'self' https://lichess.org https://api.chess.com",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ');

const contentSecurityPolicy = (): Plugin => ({
  name: 'content-security-policy',
  apply: 'build',
  transformIndexHtml: () => [
    { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' },
  ],
});

export default defineConfig({
  // Relative by default, so the build works at a site’s root or in any folder.
  base: process.env.BASE_PATH ?? './',
  plugins: [react(), contentSecurityPolicy()],
  test: {
    include: ['tests/unit/**/*.test.ts'],
    setupFiles: ['fake-indexeddb/auto'],
    // Some tests run the real engine, which is slow on small CI machines.
    testTimeout: 30_000,
  },
});
