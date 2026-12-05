import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// The chat API compares Origin and Host on browser requests.
const chatService = { target: 'http://127.0.0.1:8001', changeOrigin: false };

export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    strictPort: true,
    proxy: {
      '/api': chatService,
      '/apps': chatService,
    },
  },
});
