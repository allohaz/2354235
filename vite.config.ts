import { defineConfig } from 'vite';

// base './' — относительные пути, работает на GitHub Pages в любом репозитории.
export default defineConfig({
  base: './',
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 1500,
  },
});
