import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

const apiPort = process.env.API_PORT || '5001';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@':          path.resolve(import.meta.dirname, './src'),
      '@components': path.resolve(import.meta.dirname, './src/components'),
      '@pages':     path.resolve(import.meta.dirname, './src/pages'),
      '@hooks':     path.resolve(import.meta.dirname, './src/hooks'),
      '@context':   path.resolve(import.meta.dirname, './src/context'),
      '@services':  path.resolve(import.meta.dirname, './src/services'),
      '@utils':     path.resolve(import.meta.dirname, './src/utils'),
      '@types':     path.resolve(import.meta.dirname, './src/types'),
      '@constants': path.resolve(import.meta.dirname, './src/constants'),
      '@styles':    path.resolve(import.meta.dirname, './src/styles'),
    },
  },
  server: {
    port: 3000,
    headers: { 'Permissions-Policy': 'display-capture=()' },
    proxy: {
      // Development backend port (matches server PORT)
      '/api':    { target: `http://localhost:${apiPort}`, changeOrigin: true },
      '/socket.io': { target: `http://localhost:${apiPort}`, ws: true },
    },
  },
  preview: { headers: { 'Permissions-Policy': 'display-capture=()' } },
  build: {
    outDir: 'dist/client',
    sourcemap: false,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'icons', includeDependenciesRecursively: false, test: /node_modules[\\/]lucide-react[\\/]/ },
            // Assign shared dependencies to core first to avoid circular imports.
            { name: 'tf-webgl', priority: 1, test: /@tensorflow[\\/]tfjs-backend-webgl[\\/]/ },
            { name: 'tf-cpu', priority: 2, test: /@tensorflow[\\/]tfjs-backend-cpu[\\/]/ },
            { name: 'tf-core', priority: 3, test: /@tensorflow[\\/]tfjs-(core|converter)[\\/]/ },
          ],
        },
      },
    },
  },
});
