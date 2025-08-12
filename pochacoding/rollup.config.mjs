import typescript from '@rollup/plugin-typescript';

export default {
  input: 'src/pochacoding.ts',
  output: { file: 'dist/pochacoding.js', format: 'iife', sourcemap: true },
  plugins: [typescript({ sourceMap: true })],
  watch: { clearScreen: false }
};