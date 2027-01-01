// Makes each kind of new game the way a person would, then runs the tests that came with it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile), root = join(import.meta.dirname, '..'), TEXT = /\.(js|mjs|json|css|html|md|toml|blood|just)$|justfile$|\.gitignore$/;
const box = mkdtempSync(join(tmpdir(), 'artery-starters-'));
const tool = join(box, 'artery-sdk');
await run('go', ['build', '-o', tool, './pipelines/sdk-pack/main.go'], { cwd: root });
test.after(() => rmSync(box, { recursive: true, force: true }));

const init = (dir, ...more) => run(tool, ['init', '--sdk', join(root, 'sdk'), '--dir', dir, '--slug', 'moth-keep', '--title', 'Moth & Keep', ...more], { cwd: root });
const files = (dir) => readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => join(f.parentPath, f.name));

for (const [kind, flags, needs] of [
  ['plain', [], ['site/index.html', 'justfile', 'artery.json', 'site/src/index.js']],
  ['2D', ['--2d'], ['README.md', 'artery.json', 'site/game/game.js', 'site/src/artery-engine2d.js', 'site/src/sfx-sprites.js', 'test/playtest.json']],
  ['first-person', ['--3d'], ['README.md', 'artery.json', 'site/game/game.js', 'site/src/artery-engine3d.js', 'site/src/vendor/three.js', 'site/src/vendor/three-LICENSE', 'site/assets/tex/stone.jpg', 'level/the-keep.level.json', 'test/playtest.json']],
]) {
  test(`a new ${kind} game is complete, and its own tests pass`, async () => {
    const dir = join(box, kind);
    await init(dir, ...flags);
    for (const f of needs) assert.ok(existsSync(join(dir, f)), `${f} is missing`);
    for (const f of files(dir)) {
      if (!TEXT.test(f) || f.includes('/vendor/')) continue;
      const text = readFileSync(f, 'utf8');
      assert.doesNotMatch(text, /__(TITLE|SLUG|IDENT|ARTERY)__/, `${f} still has a blank in it`);
      if (!f.endsWith('justfile')) assert.ok(!text.includes(homedir()), `${f} names a folder on this computer`);
    }
    // Every file the game loads is one that's there
    for (const f of files(join(dir, 'site')).filter((x) => x.endsWith('.js') && !x.includes('/vendor/'))) {
      for (const [, from] of readFileSync(f, 'utf8').matchAll(/^(?:import|export)[^'"]*?from\s+['"](\.[^'"]+)['"]/gm)) {
        assert.ok(existsSync(join(f, '..', from)), `${f} asks for ${from}`);
      }
    }
    const own = join(dir, 'test');
    if (!existsSync(own)) return;
    const tests = readdirSync(own).filter((f) => f.endsWith('.test.mjs')).map((f) => join(own, f));
    const env = { ...process.env };
    delete env.NODE_TEST_CONTEXT; // or the inner run reports to us instead of finishing by itself
    await run(process.execPath, ['--test', ...tests], { cwd: dir, env });
  });
}

test('a folder with something in it is left alone', async () => {
  const dir = mkdtempSync(join(box, 'mine-'));
  writeFileSync(join(dir, 'notes.txt'), 'keep me');
  await assert.rejects(init(dir, '--fps'));
  assert.deepEqual(readdirSync(dir), ['notes.txt']);
});

test('a game made far from Artery is told how to find it, and one next door is not', async () => {
  const far = await init(join(box, 'far'), '--2d');
  assert.match(far.stdout, /ARTERY_ROOT=/);
  const near = mkdtempSync(join(root, '.starter-near-'));
  try { assert.doesNotMatch((await init(near, '--2d')).stdout, /ARTERY_ROOT=/); } finally { rmSync(near, { recursive: true, force: true }); }
});

test('a title can use the signs and accents people really type', async () => {
  const { write, widthOf } = await import('../starters/menu/lettering.js');
  const drawn = (text) => { const at = []; write({ fillRect: (x, y) => at.push(`${x},${y}`) }, text, 0, 0); return at.join(' '); };
  for (const c of '&"#@$*=_;<>[]') assert.notEqual(drawn(c), drawn('?'), `${c} is missing`);
  assert.equal(drawn('Café’s “Élan” – 2'), drawn('CAFE\'S "ELAN" - 2'));
  assert.equal(drawn('漢'), drawn('?'));
  assert.ok(widthOf('Tom & Jerry') > 40);
});

test('stand-in sounds come out the same every time, and a cue can have a dash in its name', async () => {
  const list = join(box, 'sounds.json'), [one, two] = [join(box, 'raw-1'), join(box, 'raw-2')];
  writeFileSync(list, JSON.stringify({ cues: [
    { id: 'mag-out', category: 'ui', gen_duration: 0.5, max_duration: 0.2, synth: [{ tone: [300, 120], length: 0.12, gain: 0.8 }, { noise: [900, 400], length: 0.1, gain: 0.4 }] },
  ] }));
  const make = (dir) => run('go', ['run', './pipelines/stand-in-sounds/main.go', '--list', list, '--out', dir], { cwd: root });
  await make(one);
  await make(two);
  assert.deepEqual(readFileSync(join(one, 'mag-out.mp3')), readFileSync(join(two, 'mag-out.mp3')));
  const js = join(box, 'sprites.mjs');
  await run('go', ['run', './pipelines/sfx-pack/main.go', '--manifest', list, '--cache', one, '--out', join(box, 'audio'), '--js-out', js], { cwd: root });
  assert.match(readFileSync(js, 'utf8'), /"mag-out": \[\d+, \d+\]/);
  await import(js);
});
