import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { createFormDefinitionHandler } from './src/mock-server/form-definition';

function serveFormDefinitions(server) {
  const configPath = resolve(server.config.root, 'runtime-config/forms.json');
  const getFormDefinition = createFormDefinitionHandler(
    () => readFile(configPath, 'utf8'),
    (reason) => server.config.logger.warn(`[form-definition] ${reason}`),
  );

  server.middlewares.use(async (request, response, next) => {
    const url = new URL(request.url, 'http://localhost');
    if (url.pathname !== '/api/form-definition') return next();

    response.setHeader('Content-Type', 'application/json');
    if (request.method !== 'GET') {
      response.statusCode = 405;
      response.setHeader('Allow', 'GET');
      return response.end(JSON.stringify({ message: 'Method not allowed.' }));
    }

    const result = await getFormDefinition(url.searchParams);
    response.statusCode = result.status;
    for (const [name, value] of Object.entries(result.headers ?? {})) response.setHeader(name, value);
    response.end(JSON.stringify(result.body));
  });
}

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'serve-form-definitions',
      configureServer: serveFormDefinitions,
      configurePreviewServer: serveFormDefinitions,
    },
  ],
  server: {
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/runtime-config/**'] },
  },
  test: {
    environment: 'jsdom',
    globalSetup: ['./src/test/global-setup.mjs'],
    setupFiles: ['./src/test/setup.ts'],
  },
});
