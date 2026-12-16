import path from 'path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const root = path.resolve(__dirname, '../..');
// The library source lives outside this workspace, so point `react-native` at an absolute path.
const reactNativeWeb = path.dirname(
  require.resolve('react-native-web/package.json')
);

// Runs the real library source under react-native-web. `.web.ts(x)` is tried first so the
// browser implementation in src/web is picked instead of the native module.
export default defineConfig({
  root: __dirname,
  plugins: [react()],
  resolve: {
    extensions: [
      '.web.tsx',
      '.web.ts',
      '.web.js',
      '.tsx',
      '.ts',
      '.js',
      '.json',
    ],
    alias: {
      'react-native': reactNativeWeb,
      'react-native-rn-credential-manager': path.join(root, 'src/index.tsx'),
    },
  },
  server: { port: 5173, strictPort: false },
  build: { outDir: path.join(__dirname, 'dist'), emptyOutDir: true },
});
