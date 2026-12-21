/// <reference types="vitest/config" />
import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'

/** Único `.env` del proyecto, en la raíz del repo (lo comparte con el backend). */
const ENV_DIR = path.resolve(import.meta.dirname, '..')

/**
 * Un build no puede salir con datos simulados ni con una API pública sin HTTPS
 * (localhost se permite para probar el build en la propia máquina).
 */
function assertBuildEnv(env: Record<string, string>) {
  const problems: string[] = []
  const apiUrl = env.VITE_API_BASE_URL ?? ''
  if (env.VITE_MARKETPLACE_DATA_SOURCE !== 'http') problems.push('VITE_MARKETPLACE_DATA_SOURCE debe ser "http" (no se publican datos simulados).')
  if (!/^https:\/\//.test(apiUrl) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(apiUrl)) {
    problems.push('VITE_API_BASE_URL debe ser una URL https:// absoluta (o http://localhost).')
  }
  if (problems.length > 0) {
    throw new Error(`Configuración inválida en .env:\n - ${problems.join('\n - ')}`)
  }
}

/**
 * Escribe `dist/.vite/initial-load.json`: archivos, CSS y módulos que el navegador descarga al abrir cualquier URL (la
 * entrada y sus importaciones estáticas) y lo que añade cada app de `src/apps/*` al entrar en ella. Lo comprueba
 * `scripts/check-bundle.mjs` (F6).
 */
function initialLoadReport(): Plugin {
  return {
    name: 'autopartco-initial-load',
    apply: 'build',
    generateBundle(_options, bundle) {
      const chunks = Object.values(bundle).filter((item) => item.type === 'chunk')
      const byFile = new Map(chunks.map((chunk) => [chunk.fileName, chunk]))
      const root = import.meta.dirname.replaceAll('\\', '/')
      const relative = (id: string) => id.replaceAll('\\', '/').replace(`${root}/`, '')
      /** Archivos JS que se descargan al cargar `start` (sus importaciones estáticas), sin los de `skip`. */
      const closure = (start: string, skip = new Set<string>()) => {
        const files = new Set<string>()
        const visit = (fileName: string) => {
          if (files.has(fileName) || skip.has(fileName)) return
          files.add(fileName)
          byFile.get(fileName)?.imports.forEach(visit)
        }
        visit(start)
        return files
      }
      const css = (files: Set<string>) => [...new Set([...files].flatMap((file) => [...(byFile.get(file)?.viteMetadata?.importedCss ?? [])]))]
      const modules = (files: Set<string>) => [...files].flatMap((file) => byFile.get(file)?.moduleIds ?? []).map(relative)

      const entry = chunks.find((chunk) => chunk.isEntry)
      if (!entry) return
      const initial = closure(entry.fileName)
      // Lo que añade cada app al entrar en ella (su módulo de rutas y lo que importa), aparte de la entrada.
      const apps = Object.fromEntries(
        chunks
          .filter((chunk) => /src\/apps\/\w+\/routes\.tsx$/.test(relative(chunk.facadeModuleId ?? '')))
          .map((chunk) => {
            const name = relative(chunk.facadeModuleId ?? '').split('/')[2]
            const files = closure(chunk.fileName, initial)
            return [name, { files: [...files], css: css(files) }]
          }),
      )
      this.emitFile({
        type: 'asset',
        fileName: '.vite/initial-load.json',
        source: JSON.stringify(
          { entry: entry.fileName, files: [...initial], css: css(initial), modules: modules(initial), apps },
          null,
          2,
        ),
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode, command }) => {
  if (command === 'build') {
    assertBuildEnv(loadEnv(mode, ENV_DIR, 'VITE_'))
  }
  return {
    envDir: ENV_DIR,
    plugins: [react(), tailwindcss(), initialLoadReport()],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, './src'),
      },
    },
    test: {
      environment: 'jsdom',
      include: ['src/**/*.test.ts'],
      restoreMocks: true,
    },
  }
})
