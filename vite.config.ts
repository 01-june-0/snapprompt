import { build, defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { crx, type CrxPlugin } from '@crxjs/vite-plugin';
import { fileURLToPath, URL } from 'node:url';
import manifest from './manifest.config';

const contentEntry = 'src/content/index.ts';
const contentFile = 'src/content/index.js';
const resolve = {
  alias: {
    '@': fileURLToPath(new URL('./src', import.meta.url)),
    '@shared': fileURLToPath(new URL('./src/shared', import.meta.url)),
  },
};

function devContentBundle(): CrxPlugin {
  type Manifest = Parameters<NonNullable<CrxPlugin['transformCrxManifest']>>[0];
  let contentScripts: Manifest['content_scripts'];
  return {
    // crxjs의 개발용 매니페스트 빌드는 crx: 접두사가 붙은 플러그인을 사용한다.
    name: 'crx:snapprompt-dev-content-bundle',
    apply: 'serve',
    enforce: 'post',
    transformCrxManifest(manifest) {
      contentScripts = manifest.content_scripts;
      delete manifest.content_scripts;
      return manifest;
    },
    async renderCrxManifest(manifest) {
      // crxjs는 개발 서버에서 정적 콘텐츠 엔트리를 ESM 로더로 변환한다.
      const result = await build({
        configFile: false,
        logLevel: 'warn',
        resolve,
        build: {
          write: false,
          copyPublicDir: false,
          rollupOptions: {
            input: contentEntry,
            output: { format: 'iife', inlineDynamicImports: true },
          },
        },
      });
      const output = 'output' in result ? result.output : [];
      const [chunk] = output;
      if (output.length !== 1 || chunk?.type !== 'chunk') {
        throw new Error('Expected a single development content script bundle');
      }
      this.emitFile({ type: 'asset', fileName: contentFile, source: chunk.code });
      manifest.content_scripts = contentScripts?.map((script) => ({ ...script, js: [contentFile] }));
      delete manifest.web_accessible_resources;
      return manifest;
    },
  };
}

export default defineConfig({
  plugins: [
    preact(),
    crx({
      manifest,
      // 개발 중 콘텐츠 스크립트와 의존 파일을 수정하면 npm run dev를 재시작한 뒤
      // 확장 프로그램과 대상 탭을 새로고침해 단일 번들을 다시 주입한다.
      contentScripts: { standaloneFiles: [contentEntry] },
    }),
    devContentBundle(),
  ],
  resolve,
  build: {
    target: 'esnext',
    sourcemap: process.env.SP_SOURCEMAP !== '0' && process.env.SP_SOURCEMAP !== 'false',
  },
  server: {
    port: 5173,
    strictPort: true,
    hmr: {
      port: 5173,
    },
  },
});
