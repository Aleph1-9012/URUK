import { defineConfig } from 'astro/config';
import { canonical } from './src/lib/site';

export default defineConfig({
  site: canonical('/'),
  trailingSlash: 'always',
  output: 'static',
  server: { host: '127.0.0.1', port: 4321 },
  vite: {
    server: { strictPort: true },
    preview: { strictPort: true },
  },
  devToolbar: { enabled: false },
  build: { inlineStylesheets: 'always' },
  prefetch: { prefetchAll: true, defaultStrategy: 'hover' },
});
