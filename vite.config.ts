import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  optimizeDeps: {
    include: ['clipper-lib', 'js-yaml', '@techstark/opencv-js'],
    exclude: ['pdfjs-dist', 'onnxruntime-web'],
  },
  build: {
    target: 'es2022',
  },
});
