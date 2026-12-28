import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

const apiPort = process.env.API_PORT || '5001';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@':          path.resolve(__dirname, './src'),
      '@components': path.resolve(__dirname, './src/components'),
      '@pages':     path.resolve(__dirname, './src/pages'),
      '@hooks':     path.resolve(__dirname, './src/hooks'),
      '@context':   path.resolve(__dirname, './src/context'),
      '@services':  path.resolve(__dirname, './src/services'),
      '@utils':     path.resolve(__dirname, './src/utils'),
      '@types':     path.resolve(__dirname, './src/types'),
      '@constants': path.resolve(__dirname, './src/constants'),
      '@styles':    path.resolve(__dirname, './src/styles'),
    },
  },
  server: {
    port: 3000,
    proxy: {
      // Development backend port (matches server PORT)
      '/api':    { target: `http://localhost:${apiPort}`, changeOrigin: true },
      '/socket.io': { target: `http://localhost:${apiPort}`, ws: true },
    },
  },
  build: {
    outDir: 'dist/client',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          vendor:   ['react', 'react-dom', 'react-router-dom'],
          charts:   ['recharts'],
          icons:    ['lucide-react'],
          utils:    ['axios', 'zustand', 'date-fns'],
          ai:       ['@tensorflow/tfjs', '@tensorflow-models/blazeface'],
        },
      },
    },
  },
});
