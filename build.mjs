import * as esbuild from 'esbuild';
import { cpSync, mkdirSync, rmSync, existsSync } from 'node:fs';

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist/content', { recursive: true });
await esbuild.build({
  entryPoints: { tv: 'src/tv/main.js', phone: 'src/phone/main.js' },
  bundle: true, format: 'esm', splitting: true, outdir: 'dist', minify: true,
  sourcemap: true, target: ['es2020'], logLevel: 'warning',
});
cpSync('web', 'dist', { recursive: true });
cpSync('node_modules/@fontsource/press-start-2p/files/press-start-2p-latin-400-normal.woff2', 'dist/pixel.woff2');
for (const c of ['bible', 'general', 'sports', 'lotr', 'disney', 'ferndale', 'disneymovies', 'christmas', 'marvel', 'sports8090', 'music8090', 'canada', 'ushistory', 'cahistory', 'ragnarok', 'fifties']) {
  if (existsSync(`content/${c}.json`)) cpSync(`content/${c}.json`, `dist/content/${c}.json`);
}
console.log('built dist/');
