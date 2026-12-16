import { readFileSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
const read = (p) => readFileSync(p, 'utf8')
const pkg = JSON.parse(read('package.json'))
const app = JSON.parse(read('app.json'))
assert.equal(pkg.version, app.version)
assert.equal(app.slug, 'deckcraft')
assert.equal(app.name, 'Folio')
const files = readdirSync('bundle', { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile())
  .map((f) => f.parentPath.replaceAll('\\', '/') + '/' + f.name)
  .sort()
const tracked = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' })
  .split('\0')
  .filter(Boolean)
const forbidden =
  /(^|\/)(\.env[^/]*|\.anna|\.npmrc|credentials.*\.json|[^/]+\.(pem|pfx|key))(\/|$)/i
const secrets =
  /(?:github_pat_|gh[pousr]_|sk-proj-|AKIA)[A-Za-z0-9_-]{16,}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|Bearer\s+[A-Za-z0-9_.-]{32,}|[?&]X-Amz-Signature=[a-f0-9]{32,}/i
for (const p of [...tracked, ...files]) {
  assert.ok(!forbidden.test(p), 'Excluded path: ' + p)
  assert.ok(!secrets.test(read(p)), 'Potential credential: ' + p)
}
const hash = (b) => createHash('sha256').update(b).digest('hex')
const assets = ['app.json', 'manifest.json', ...files].map((path) => {
  const b = path.endsWith('.json')
    ? Buffer.from(read(path).replaceAll('\r\n', '\n'))
    : readFileSync(path)
  return { path, bytes: b.length, sha256: hash(b) }
})
const release = {
  version: pkg.version,
  commit: execFileSync('git', ['rev-parse', 'HEAD'], {
    encoding: 'utf8',
  }).trim(),
  sha256: hash(JSON.stringify(assets)),
  bundleBytes: assets.slice(2).reduce((n, a) => n + a.bytes, 0),
  assets,
}
mkdirSync('reports', { recursive: true })
writeFileSync('reports/release.json', JSON.stringify(release, null, 2))
console.log(release.commit, release.sha256, release.bundleBytes, 'bytes')
