import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// The build the page names in its version badge, v0.YYYYMMDD.HHMM.<sha>: the
// commit's minute on the Chicago clock, as in the other Dr.XAS apps. A drxas release is a `git archive` with no .git,
// so ops/deploy.sh leaves build.json at the release root before this build
// runs; a checkout (local, Render) asks git. Only the date and commit reach
// the bundle.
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

// YYYYMMDD.HHMM in Chicago, 24-hour; empty for a date that does not parse.
function chicagoMinute(date) {
  const when = new Date(date)
  if (Number.isNaN(when.getTime())) return ''
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(when).map(part => [part.type, part.value]))
  return `${parts.year}${parts.month}${parts.day}.${parts.hour}${parts.minute}`
}

// The full build time for the tooltip, on the same Chicago clock as the label,
// e.g. 2026-12-17 22:44:23 CST; a date that does not parse is shown as given.
function chicagoTime(value) {
  const when = new Date(value)
  if (Number.isNaN(when.getTime())) return value
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23', timeZoneName: 'short',
  }).formatToParts(when).map((part) => [part.type, part.value]))
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}:${parts.second} ${parts.timeZoneName}`
}

function buildInfo() {
  const release = releaseBuild()
  const first = (...values) => values.find(value => typeof value === 'string' && value.trim())?.trim() ?? ''
  const fullSha = first(process.env.APP_BUILD_SHA, release.sha, process.env.RENDER_GIT_COMMIT, git(['rev-parse', 'HEAD']))
  const date = first(process.env.APP_BUILD_DATE, release.date, git(['log', '-1', '--format=%cI']), new Date().toISOString())
  const sha = /^[0-9a-f]{5,40}$/i.test(fullSha) ? fullSha.toLowerCase() : ''
  const suffix = [chicagoMinute(date), sha.slice(0, 5)].filter(Boolean).join('.')
  return { label: suffix ? `v0.${suffix}` : '', date: chicagoTime(date), sha }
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
