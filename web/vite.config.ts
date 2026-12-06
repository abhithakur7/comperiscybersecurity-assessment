import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// The browser calls /graphql (and /auth to log in and out) on the Vite server, which forwards
// them to the Task 2.1 API (`pnpm api:dev`, port 4000). Same origin, so the API needs no CORS
// setup, and the session cookie stays first-party.
const proxy = { '/graphql': 'http://localhost:4000', '/auth': 'http://localhost:4000' };

export default defineConfig({
  plugins: [react()],
  server: { proxy },
  preview: { proxy },
});
