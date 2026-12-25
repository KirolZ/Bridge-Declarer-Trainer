import { readFileSync } from 'node:fs';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { LOCAL_API, PRODUCTION_API } from './src/game/account';

/**
 * The security headers nginx sends in production (`add_header Name "value" always;`), so that
 * `vite preview` — and with it e2e — runs under the same CSP. One source of truth.
 */
function securityHeaders(): Record<string, string> {
  const conf = readFileSync(new URL('./docker/security-headers.conf', import.meta.url), 'utf8');
  const headers: Record<string, string> = {};
  for (const m of conf.matchAll(/^\s*add_header\s+(\S+)\s+"([^"]*)"/gm)) headers[m[1]!] = m[2]!;
  return headers;
}

/** Ships the DDS license next to the app (Apache-2.0 asks for it); the home page links to it. */
function ddsLicense(): Plugin {
  return {
    name: 'dds-license',
    apply: 'build',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'LICENSE-DDS.txt',
        source: readFileSync(new URL('./src/solver/dds/LICENSE-DDS', import.meta.url), 'utf8'),
      });
    },
  };
}

/**
 * Cloudflare Web Analytics: Pages injects a beacon script from the first host, which reports to
 * the second. Allowed on Cloudflare only; the Docker CSP stays same-origin.
 */
const CLOUDFLARE_ANALYTICS: Record<string, string> = {
  'script-src': 'https://static.cloudflareinsights.com',
  'connect-src': 'https://cloudflareinsights.com',
};

/**
 * The account API (TASKS M42): the real one on Cloudflare, the one on this machine for
 * `vite preview` (and e2e). The Docker CSP has neither: no account there (`apiBaseFor`).
 */
const CLOUDFLARE_SOURCES: Record<string, string> = {
  ...CLOUDFLARE_ANALYTICS,
  'connect-src': `${CLOUDFLARE_ANALYTICS['connect-src']} ${PRODUCTION_API}`,
};
const PREVIEW_SOURCES: Record<string, string> = { 'connect-src': LOCAL_API };

function previewHeaders(): Record<string, string> {
  const headers = securityHeaders();
  const csp = headers['Content-Security-Policy'];
  if (csp) headers['Content-Security-Policy'] = withSources(csp, PREVIEW_SOURCES);
  return headers;
}

function withSources(csp: string, extra: Record<string, string>): string {
  return csp
    .split(';')
    .map((d) => d.trim())
    .map((d) => {
      const source = extra[d.split(/\s+/)[0]!];
      return source ? `${d} ${source}` : d;
    })
    .join('; ');
}

/**
 * Cloudflare Pages reads `_headers` from the output folder, so it sends the same headers as nginx
 * (plus the Web Analytics hosts and the account API in the CSP).
 * No `Cache-Control`: the default of Pages revalidates every file (a 304 when it has not changed).
 * Never "cache for a year" here, hashed name or not: while a deploy spreads, a new file may be
 * missing for a moment, and the edge and browsers would keep that wrong answer (M51).
 */
function cloudflareHeaders(): Plugin {
  return {
    name: 'cloudflare-headers',
    apply: 'build',
    generateBundle() {
      const headers = securityHeaders();
      const csp = headers['Content-Security-Policy'];
      if (!csp) throw new Error('docker/security-headers.conf has no Content-Security-Policy');
      headers['Content-Security-Policy'] = withSources(csp, CLOUDFLARE_SOURCES);
      const lines = Object.entries(headers).map(([name, value]) => `  ${name}: ${value}`);
      this.emitFile({
        type: 'asset',
        fileName: '_headers',
        source: [
          '# Generated from docker/security-headers.conf by vite.config.ts. Do not edit.',
          '/*',
          ...lines,
          '',
        ].join('\n'),
      });
    },
  };
}

export default defineConfig({
  // Relative asset paths so dist/ works from any sub-path (nginx, GitHub Pages, Cloudflare Pages).
  base: './',
  // Not the default `assets`: those addresses may be cached wrong for a year (M51).
  build: { assetsDir: 'app' },
  plugins: [react(), tailwindcss(), ddsLicense(), cloudflareHeaders()],
  worker: { format: 'es' },
  server: { port: 5173 },
  preview: { port: 4173, headers: previewHeaders() },
});
