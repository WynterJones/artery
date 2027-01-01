import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

// The list of games: which engine each one draws with, and which Artery version its copies are from.

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const tool = join(root, 'dist', 'artery-sdk')
const git = (dir, ...args) => execFileSync('git', ['-C', dir, '-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', ...args])

// A small Artery with two versions in its history, and a game beside it
function shelf(t) {
  const home = mkdtempSync(join(tmpdir(), 'artery-games-'))
  t.after(() => rmSync(home, { recursive: true, force: true }))
  const artery = join(home, 'artery')
  cpSync(join(root, 'sdk'), join(artery, 'sdk'), { recursive: true })
  git(home, 'init', '-q', artery)
  const release = (version, mark) => {
    const bars = join(artery, 'sdk', 'artery-bars.js')
    writeFileSync(bars, `${readFileSync(join(root, 'sdk', 'artery-bars.js'), 'utf8')}\n// ${mark}\n`)
    const stage = join(artery, 'sdk', 'artery-2d.js')
    writeFileSync(stage, `${readFileSync(join(root, 'sdk', 'artery-2d.js'), 'utf8')}\n// ${mark}\n`)
    const lock = join(artery, 'sdk', 'sdk-lock.json')
    execFileSync(tool, ['sync', '--sdk', join(artery, 'sdk'), '--target', join(home, 'spare')], { stdio: 'pipe' })
    const now = JSON.parse(readFileSync(lock, 'utf8'))
    writeFileSync(lock, JSON.stringify({ ...now, engineVersion: version }))
    git(artery, 'add', '-A')
    git(artery, 'commit', '-qm', version)
  }
  const game = (name, { engine = '2d', only = 'artery-bars.js', main = "import { Engine2D } from './sdk/artery-engine2d.js'\nnew Engine2D()\n" } = {}) => {
    const sdk = join(home, name, 'game', 'sdk')
    mkdirSync(sdk, { recursive: true })
    execFileSync(tool, ['sync', '--sdk', join(artery, 'sdk'), '--target', sdk, '--only', only], { stdio: 'pipe' })
    // The tool writes its own version into the lock, and this Artery has other ones
    git(artery, 'checkout', '-q', '--', 'sdk/sdk-lock.json')
    writeFileSync(join(home, name, 'game', 'main.js'), main)
    if (engine) writeFileSync(join(home, name, 'game', 'artery.json'), JSON.stringify({ engine }))
    return sdk
  }
  const list = names => {
    writeFileSync(join(artery, 'games.json'), JSON.stringify(names.map(name => ({ name, sdk: `../${name}/game/sdk` }))))
    return spawnSync(tool, ['games', '--sdk', join(artery, 'sdk')], { encoding: 'utf8' })
  }
  return { release, game, list, home }
}
const line = (out, name) => out.stdout.split('\n').find(l => l.startsWith(name)) ?? ''

test('the list says which version each game is on, and which is behind', t => {
  const { release, game, list } = shelf(t)
  release('1.0.0', 'first')
  game('old')
  release('1.1.0', 'second')
  game('new')
  const out = list(['old', 'new', 'gone'])
  assert.equal(out.status, 0, out.stderr)
  assert.match(line(out, 'old'), /2d\s+1\.0\.0\s+behind/)
  assert.match(line(out, 'new'), /2d\s+1\.1\.0\s+up to date, 1 file$/)
  assert.match(line(out, 'gone'), /not on this computer/)
  assert.match(out.stdout, /\n1 behind\./)
})

test('a game that is only behind has not brought a renderer of its own', t => {
  const { release, game, list } = shelf(t)
  release('1.0.0', 'first')
  const sdk = game('old', { only: 'artery-2d.js' })
  release('1.1.0', 'second')
  const out = list(['old'])
  assert.equal(out.status, 0, out.stderr)
  assert.match(line(out, 'old'), /1\.0\.0\s+behind/)
  writeFileSync(join(sdk, 'artery-2d.js'), readFileSync(join(sdk, 'artery-2d.js'), 'utf8') + '// mine now\n')
  assert.notEqual(list(['old']).status, 0)
})

test('a copy somebody changed is named', t => {
  const { release, game, list } = shelf(t)
  release('1.0.0', 'first')
  writeFileSync(join(game('odd'), 'artery-bars.js'), 'export const mine = 1\n')
  assert.match(line(list(['odd']), 'odd'), /1 of 1 files aren't Artery's: artery-bars\.js/)
})

test('a game without an engine is listed as drawing for itself, and that alone fails nothing', t => {
  const { release, game, list } = shelf(t)
  release('1.0.0', 'first')
  game('lone', { engine: null })
  const out = list(['lone'])
  assert.equal(out.status, 0, out.stderr)
  assert.match(line(out, 'lone'), /its own\s+1\.0\.0\s+up to date, 1 file, not on an engine yet/)
})

test('a game that claims an engine and draws for itself fails the list', t => {
  const { release, game, list } = shelf(t)
  release('1.0.0', 'first')
  const sdk = game('sly')
  writeFileSync(join(sdk, 'mine.js'), "const gl = document.createElement('canvas').getContext('webgl2')\n")
  const out = list(['sly'])
  assert.notEqual(out.status, 0)
  assert.match(line(out, 'sly'), /draw without Artery/)
})
