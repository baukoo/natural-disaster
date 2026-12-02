import { defineConfig } from 'vite';

// base './' para que el build funcione cargado desde file:// dentro de Electron
export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 6000,
  },
});
