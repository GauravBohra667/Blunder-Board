import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vitest/config';

// Production pages may only talk to the two chess sites. This backs up the privacy promise in the README.
// Netlify's free plan adds a "Powered by Netlify" badge that needs one inline script. This allows that exact
// script and no other. If Netlify changes it, the badge goes missing and the browser console shows the new hash.
const NETLIFY_BADGE = "'sha256-BkKP2XO6WOEc3kXOiLr2ZoY83hamalKjPY9xBcbXVuw='";

const CSP = [
  "default-src 'self'",
  `script-src 'self' 'wasm-unsafe-eval'${process.env.NETLIFY ? ` ${NETLIFY_BADGE}` : ''}`,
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
