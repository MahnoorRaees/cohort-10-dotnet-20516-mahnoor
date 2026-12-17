/// <reference types="vitest/config" />
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Adds a Content-Security-Policy to the built index.html only.
 * The dev server injects inline scripts for hot reload, so the policy is not applied there.
 */
function contentSecurityPolicy(apiUrl: string): Plugin {
  const connect = ["'self'", apiUrl ? new URL(apiUrl).origin : ''].filter(Boolean).join(' ');
  const policy = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self'",
    "font-src 'self'",
    `connect-src ${connect}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');
  return {
    name: 'taskora-csp',
    apply: 'build',
    transformIndexHtml: (html) =>
      html.replace('<head>', `<head>\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`),
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const apiUrl = env.VITE_API_URL ?? '';
  return {
    plugins: [react(), contentSecurityPolicy(apiUrl)],
    server: {
      port: 5173,
      strictPort: true,
      // In development the API runs on its own port; the proxy keeps requests same-origin.
      proxy: {
        '/api': { target: env.VITE_DEV_API_TARGET || 'http://localhost:5259', changeOrigin: true },
        // Live updates (SignalR): WebSockets, with long polling as the fallback.
        '/hubs': { target: env.VITE_DEV_API_TARGET || 'http://localhost:5259', changeOrigin: true, ws: true },
      },
    },
    // No inlined data: assets, so the Content-Security-Policy can stay at 'self'.
    build: { sourcemap: false, target: 'es2022', assetsInlineLimit: 0 },
    test: {
      globals: true,
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.ts'],
      css: false,
      restoreMocks: true,
      coverage: {
        provider: 'v8',
        reporter: ['text', 'lcov', 'json-summary'],
        include: ['src/**/*.{ts,tsx}'],
        exclude: ['src/main.tsx', 'src/test/**', 'src/**/*.test.{ts,tsx}', 'src/vite-env.d.ts'],
      },
    },
  };
});
