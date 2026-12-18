import { defineConfig } from 'vite';
export default defineConfig({
  base: './',
  server: { host: '127.0.0.1' },
  // output/ 内の検証用コピーから別版の Web Components を取り込まない。
  optimizeDeps: { entries: ['index.html', 'src/app/converter/index.html'] },
});
