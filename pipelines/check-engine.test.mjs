// A game draws with Engine2D or Engine3D. This makes one of each, plants renderers of its own in it, and
// expects `artery-sdk check` to refuse every one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { Engine2D, LOOK_2D } from '../sdk/artery-engine2d.js';
import { Engine3D, LOOK_3D } from '../sdk/artery-engine3d.js';

const run = promisify(execFile), root = join(import.meta.dirname, '..'), sdk = join(root, 'sdk');
const box = mkdtempSync(join(tmpdir(), 'artery-engine-')), tool = join(box, 'artery-sdk');
await run('go', ['build', '-o', tool, '.'], { cwd: join(root, 'pipelines/sdk-pack') });
test.after(() => rmSync(box, { recursive: true, force: true }));

const check = async (dir) => {
  try { const r = await run(tool, ['check', '--sdk', sdk, '--target', join(dir, 'site/src')]); return { ok: true, said: r.stdout + r.stderr }; }
  catch (e) { return { ok: false, said: e.stdout + e.stderr }; }
};
const made = {};
for (const [kind, flag] of [['2d', '--2d'], ['3d', '--3d'], ['none', null]]) {
  made[kind] = join(box, `made-${kind}`);
  await run(tool, ['init', '--sdk', sdk, '--dir', made[kind], '--slug', 'moth-keep', ...(flag ? [flag] : [])], { cwd: root });
}
let n = 0;
/** A fresh copy of one of the games, with more in it. */
const game = (kind, files = {}) => {
  const dir = join(box, `game-${n++}`);
  cpSync(made[kind], dir, { recursive: true });
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(join(dir, name, '..'), { recursive: true });
    appendFileSync(join(dir, name), text);
  }
  return dir;
};

test('a new game passes as it comes, whichever engine it has', async () => {
  for (const kind of ['2d', '3d', 'none']) {
    const { ok, said } = await check(made[kind]);
    assert.ok(ok, said);
    assert.match(said, new RegExp(`draws without Artery \\(engine: ${kind}\\)`));
  }
});

test('only a 3D game gets the 3D engine and Three.js', () => {
  for (const [kind, has] of [['3d', true], ['2d', false], ['none', false]]) {
    for (const f of ['artery-engine3d.js', 'vendor/three.js', 'vendor/three-LICENSE']) assert.equal(existsSync(join(made[kind], 'site/src', f)), has, `${kind} ${f}`);
    assert.ok(existsSync(join(made[kind], 'site/src/artery-engine2d.js')));
  }
});

for (const [what, text] of Object.entries({
  'a WebGL context': "const gl = canvas.getContext('webgl2', { alpha: false });",
  'a context whose kind is worked out': "const kind = 'web' + 'gl2'; const gl = canvas.getContext(kind);",
  'a WebGPU context': 'const gpu = canvas.getContext(`webgpu`);',
  'the WebGPU adapter': 'const a = await navigator.gpu.requestAdapter();',
  'a renderer from Three.js': 'const r = new T.WebGLRenderer({ canvas });',
  'a renderer under another name': "import { WebGLRenderer as R } from '../src/vendor/three.js';",
  'the 2D stage without its engine': "import { ArteryStage2D } from '../src/artery-2d.js'; const s = new ArteryStage2D(canvas);",
  'another game library': 'const game = new Phaser.Game({});',
  'the 2D stage by way of a namespace': "import * as A from '../src/artery-2d.js'; const s = new A.ArteryStage2D(canvas);",
  'a context asked for in brackets': "const gl = canvas['getContext']('webgl2');",
  'Pixi by name': "import { Application } from 'pixi.js'; const app = new Application();",
  'Babylon by name': "import { Engine } from '@babylonjs/core/Engines/engine'; const e = new Engine(canvas);",
  'Kaplay from the web': "import kaplay from 'https://unpkg.com/kaplay@3001/dist/kaplay.mjs'; kaplay();",
  'Three.js from the web, without saying https': "import * as THREE from '//cdn.jsdelivr.net/npm/three@0.180/build/three.module.js'; new THREE.Scene();",
  'a bundle that is all one line': `const u='//',k="/*";${'let a=1;'.repeat(400)}const r=new WebGLRenderer({canvas});`,
  'a renderer between two strings that look like a comment': "const any = 'image/*'; const r = new WebGLRenderer({}); const all = '*/*';",
})) {
  test(`${what} is refused`, async () => {
    for (const kind of ['2d', '3d', 'none']) {
      const { ok, said } = await check(game(kind, { 'site/game/own.js': text }));
      assert.ok(!ok, `${kind} let it through`);
      assert.match(said, /ENGINE .*own\.js draws for itself/);
      assert.match(said, /add it to Artery/);
    }
  });
}

test('it looks in the page and in folders further down too', async () => {
  for (const name of ['site/index.html', 'site/game/deep/down/view.mjs']) {
    const { ok, said } = await check(game('3d', { [name]: "\n<script>document.querySelector('canvas').getContext('webgl')</script>\n" }));
    assert.ok(!ok, name);
    assert.ok(said.includes(name), said);
  }
});

test('a second copy of Three.js is refused, minified and all', async () => {
  const three = readFileSync(join(sdk, 'vendor/three.js'), 'utf8');
  const { ok, said } = await check(game('3d', { 'site/lib/three.min.js': `${three}\n// mine` }));
  assert.ok(!ok, said);
  assert.match(said, /three\.min\.js draws for itself/);
});

test('it reads TypeScript, tests the game ships and script tags from elsewhere', async () => {
  for (const [name, text] of [['site/game/own.ts', "const gl = canvas.getContext('webgl2') as WebGL2RenderingContext;"], ['site/test/own.js', 'new T.WebGLRenderer();'],
    ['site/index.html', '<script src="https://cdn.jsdelivr.net/npm/phaser@3/dist/phaser.min.js"></script>'], ['site/more.html', '<script type="importmap">{"imports":{"three":"https://unpkg.com/three@0.160.0/build/three.module.js"}}</script>']]) {
    const { ok, said } = await check(game('2d', { [name]: text }));
    assert.ok(!ok, name);
    assert.ok(said.includes(name), said);
  }
});

test('an engine counts however the game names it', async () => {
  for (const view of ["import * as Artery from '../src/artery-engine2d.js';\nexport const e = new Artery.Engine2D(canvas);", "import { Engine2D as E } from '../src/artery-engine2d.js';\nexport const e = new E(canvas);"]) {
    const dir = game('2d');
    writeFileSync(join(dir, 'site/game/view.js'), view);
    const { ok, said } = await check(dir);
    assert.ok(ok, said);
  }
});

test('the SDK is fine wherever a game keeps it, and somebody else’s getContext is none of our business', async () => {
  const { ok, said } = await check(game('2d', { 'site/assets/js/artery-2d.js': readFileSync(join(sdk, 'artery-2d.js'), 'utf8'), 'site/game/ok.js': "const c = audio.getContext(); const b = canvas.getContext('bitmaprenderer'); const says = 'not a WebGLRenderer';" }));
  assert.ok(ok, said);
});

test('a game that moves from 3D to 2D loses the 3D engine, and keeps files of its own', async () => {
  const dir = game('3d'), src = join(dir, 'site/src'), own = join(src, 'vendor/LICENSE');
  writeFileSync(own, 'mine');
  writeFileSync(join(dir, 'artery.json'), '{"engine":"2d"}');
  await run(tool, ['sync', '--sdk', sdk, '--target', src]);
  for (const f of ['artery-engine3d.js', 'vendor/three.js', 'vendor/three-LICENSE']) assert.ok(!existsSync(join(src, f)), f);
  assert.equal(readFileSync(own, 'utf8'), 'mine');
});

test('painting a picture on a canvas is fine, and so is talking about WebGL', async () => {
  const { ok, said } = await check(game('3d', { 'site/game/paint.js': "// not new WebGLRenderer()\n/* getContext('webgl2') */\nexport const g = document.createElement('canvas').getContext('2d');\n" }));
  assert.ok(ok, said);
});

test('copies of the SDK published under stamped names are fine, until somebody changes one', async () => {
  const dir = game('2d'), at = join(dir, 'site/js'), stamp = '-c93a238a95';
  mkdirSync(at);
  for (const f of ['artery-2d.js', 'artery-engine2d.js', 'artery-light2d.js']) {
    const text = readFileSync(join(sdk, f), 'utf8').replace(/(artery-[\w-]+)\.js(?=')/g, `$1${stamp}.js`);
    writeFileSync(join(at, f.replace('.js', `${stamp}.js`)), text);
  }
  const fine = await check(dir);
  assert.ok(fine.ok, fine.said);
  appendFileSync(join(at, `artery-engine2d${stamp}.js`), '\nexport const mine = 1;');
  const not = await check(dir);
  assert.ok(!not.ok);
  assert.match(not.said, /ENGINE .*artery-engine2d-c93a238a95\.js draws for itself/);
});

test('a game with no engine has to pick one before it draws', async () => {
  const { ok, said } = await check(game('none', { 'site/game/draw.js': "const g = canvas.getContext('2d');" }));
  assert.ok(!ok, said);
});

test('artery.json has to tell the truth', async () => {
  const says = (kind, engine) => { const dir = game(kind); writeFileSync(join(dir, 'artery.json'), JSON.stringify({ engine })); return check(dir); };
  assert.match((await says('2d', 'none')).said, /makes an Engine2D, but artery\.json says "none"/);
  assert.match((await says('3d', '2d')).said, /Engine/);
  assert.match((await says('2d', 'webgl')).said, /has to be "2d", "3d" or "none"/);
  const dir = game('2d');
  rmSync(join(dir, 'site/game/view.js'));
  assert.match((await check(dir)).said, /nothing here makes an Engine2D/);
});

test('a game from before the engines still passes, and is told what nobody checked', async () => {
  const dir = game('2d', { 'site/game/own.js': "canvas.getContext('webgl2');" });
  rmSync(join(dir, 'artery.json'));
  const { ok, said } = await check(dir);
  assert.ok(ok, said);
  assert.match(said, /NOTE .* has no artery\.json/);
});

test('a changed copy of Three.js counts as drift', async () => {
  const { ok, said } = await check(game('3d', { 'site/src/vendor/three.js': '\n// mine\n' }));
  assert.ok(!ok);
  assert.match(said, /DRIFT mismatch .*three\.js/);
});

test('an engine says so when it gets an option it does not have', () => {
  globalThis.matchMedia ??= () => ({ matches: false });
  assert.throws(() => new Engine2D({}, { talest: 190 }), /no option called talest/);
  assert.throws(() => new Engine3D({}, { foggy: 1 }), /no option called foggy/);
  assert.ok(Object.isFrozen(LOOK_2D) && Object.isFrozen(LOOK_3D));
});

test('both starters take everything they draw with from an engine', () => {
  for (const [at, name] of [['2d', 'PlatformView'], ['fps', 'ShooterView']]) {
    const view = readFileSync(join(root, 'starters', at, 'site/game/view.js'), 'utf8');
    assert.match(view, new RegExp(`extends ${name}\\b`));
  }
});
