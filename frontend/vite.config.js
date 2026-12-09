import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// The build the page names in its version badge, v0.YYYY.MM.DD.<count>.<sha>,
// as in the other Dr.XAS apps. A drxas release is a `git archive` with no .git,
// so ops/deploy.sh leaves build.json at the release root before this build
// runs; a checkout (local, Render) asks git. Only the date, commit count and
// commit reach the bundle.
function git(args) {
  try {
    return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  } catch {
    return ''
  }
}

function releaseBuild() {
  try {
    return JSON.parse(readFileSync(fileURLToPath(new URL('../build.json', import.meta.url)), 'utf8'))
  } catch {
    return {}
  }
}

function buildInfo() {
  const release = releaseBuild()
  const first = (...values) => values.find(value => typeof value === 'string' && value.trim())?.trim() ?? ''
  const fullSha = first(process.env.APP_BUILD_SHA, release.sha, process.env.RENDER_GIT_COMMIT, git(['rev-parse', 'HEAD']))
  const date = first(process.env.APP_BUILD_DATE, release.date, git(['log', '-1', '--format=%cI']), new Date().toISOString())
  const count = first(process.env.APP_BUILD_COUNT, release.count, git(['rev-list', '--count', 'HEAD']))
  const sha = /^[0-9a-f]{5,40}$/i.test(fullSha) ? fullSha.toLowerCase() : ''
  const suffix = [date.slice(0, 10).replace(/-/g, '.'), /^\d+$/.test(count) ? count : '', sha.slice(0, 5)].filter(Boolean).join('.')
  return { label: suffix ? `v0.${suffix}` : '', date, sha }
}

const build = buildInfo()

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  define: {
    'import.meta.env.VITE_BUILD_LABEL': JSON.stringify(build.label),
    'import.meta.env.VITE_BUILD_DATE': JSON.stringify(build.date),
    'import.meta.env.VITE_BUILD_SHA': JSON.stringify(build.sha),
  },
  server: {
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:5002',
        changeOrigin: true
      }
    }
  }
})
