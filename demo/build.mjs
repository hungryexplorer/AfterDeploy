import { build } from 'vite'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

export async function buildDemo(dir) {
  const root = fileURLToPath(new URL('./app/', import.meta.url))
  for (const release of ['A', 'B']) {
    await build({
      root, configFile: false, envFile: false, logLevel: 'error',
      define: { 'import.meta.env.VITE_RELEASE': JSON.stringify(release) },
      build: { outDir: join(dir, release), emptyOutDir: false },
    })
  }
  return { from: join(dir, 'A'), to: join(dir, 'B') }
}
