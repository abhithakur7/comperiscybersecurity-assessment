import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// The browser calls /graphql on the Vite server, which forwards it to the Task 2.1 API
// (`pnpm api:dev`, port 4000). Same origin, so the API needs no CORS setup.
const proxy = { '/graphql': 'http://localhost:4000' };

export default defineConfig({
  plugins: [react()],
  server: { proxy },
  preview: { proxy },
});
