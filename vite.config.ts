import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Content Security Policy for the production build: scripts only from the app itself, fonts from
// Google Fonts, no plugins, no external connections. The single-file build inlines its scripts, so
// it relies on the host page's policy instead.
const CSP = [
  "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com", "img-src 'self' data: blob:", "connect-src 'self'",
  "frame-src https:", "object-src 'none'", "base-uri 'self'", "form-action 'self'",
].join('; ');
const csp: Plugin = { name: 'csp', apply: 'build', transformIndexHtml: (html) => html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`) };

// `vite build --mode single` produces one self-contained HTML file (used for the hosted demo).
export default defineConfig(({ mode }) => ({
  plugins: [react(), ...(mode === 'single' ? [viteSingleFile()] : [csp])],
  build: { outDir: mode === 'single' ? 'dist-single' : 'dist', chunkSizeWarningLimit: 4000 },
}));
