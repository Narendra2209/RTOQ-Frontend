import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// The page runs on :3435 and every /api call goes through to the backend (server.js) on
// :2324. Both ports can be changed in backend/.env (BACKEND_PORT, FRONTEND_PORT), the
// same file the backend reads. `npm run build` writes frontend/build, which
// `npm run preview` (and the backend) serve.
// The backend folder is RTOQ-Backend in the split repos, backend in the original layout.
const backendDir = ['../RTOQ-Backend', '../backend']
  .map((dir) => fileURLToPath(new URL(dir, import.meta.url)))
  .find((dir) => existsSync(dir)) ?? fileURLToPath(new URL('../backend', import.meta.url));

export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, backendDir, ''), ...process.env };
  const backendPort = Number(env.BACKEND_PORT || 2324);
  const frontendPort = Number(env.FRONTEND_PORT || 3435);
  const page = {
    host: '127.0.0.1',
    port: frontendPort,
    strictPort: true,
    // changeOrigin off: the backend sees the page's own address (localhost:3435), which
    // is where the Google and Microsoft sign-ins come back to (main.jsx hands them on).
    proxy: { '/api': { target: `http://127.0.0.1:${backendPort}`, changeOrigin: false } },
  };

  return {
    plugins: [react()],
    server: page,
    preview: page,
    build: {
      outDir: 'build',
      emptyOutDir: true,
    },
  };
});
