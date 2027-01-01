// Plays a playtest's steps in the Chrome on this computer, in a clean window nobody sees, and prints one line
// of JSON. artery-playtest carries this file inside it, so a game needs Node 22 and Chrome and nothing else.
//   node browser.mjs <url> <desktop|mobile|1440x900> "step" "step" ...
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';

const args = process.argv.slice(/browser\.mjs$/.test(process.argv[1] || '') ? 2 : 1);
const [url, view, ...steps] = args;
const PATIENCE = 15000; // for one step, in milliseconds
const [width, height] = ({ desktop: '1440x900', mobile: '375x812' }[view] || view || '').split('x').map(Number);
const phone = width < 600;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function findChrome() {
  if (process.env.ARTERY_CHROME) return process.env.ARTERY_CHROME;
  const apps = ['Google Chrome', 'Chromium', 'Microsoft Edge', 'Brave Browser'].map((n) => `/Applications/${n}.app/Contents/MacOS/${n}`);
  const windows = [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean).map((d) => join(d, 'Google/Chrome/Application/chrome.exe'));
  const names = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge'];
  const found = (process.env.PATH || '').split(delimiter).flatMap((d) => names.map((n) => join(d, n)));
  return [...apps, ...windows, ...found].find((p) => existsSync(p));
}

/** Start Chrome with an empty profile and open one tab. */
async function open(profile) {
  const chrome = findChrome();
  if (!chrome) throw new Error("couldn't find Chrome. Install it, or set ARTERY_CHROME to where it is");
  const child = spawn(chrome, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `--window-size=${width},${height}`,
    '--no-first-run', '--no-default-browser-check', '--mute-audio', '--hide-scrollbars', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const address = await new Promise((done, fail) => {
    let said = '';
    child.on('error', fail);
    child.on('exit', () => fail(new Error(`Chrome closed before it started. ${said.slice(-300)}`)));
    child.stderr.on('data', (d) => {
      const m = (said += d).match(/DevTools listening on (ws:\S+)/);
      if (m) done(m[1]);
    });
    setTimeout(() => fail(new Error("Chrome didn't start in 20 seconds")), 20000).unref();
  });
  const ws = new WebSocket(address);
  await new Promise((done, fail) => { ws.onopen = done; ws.onerror = () => fail(new Error("couldn't talk to Chrome")); });
  const waiting = new Map(), hears = new Map();
  let id = 0, sessionId;
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.id) {
      const [done, fail] = waiting.get(m.id) || [];
      waiting.delete(m.id);
      if (m.error) fail?.(new Error(m.error.message));
      else done?.(m.result);
    } else hears.get(m.method)?.(m.params);
  };
  ws.onclose = () => { for (const [, fail] of waiting.values()) fail(new Error('Chrome closed')); };
  const send = (method, params = {}) => new Promise((done, fail) => {
    waiting.set(++id, [done, fail]);
    ws.send(JSON.stringify({ id, method, params, sessionId }));
  });
  const { targetInfos } = await send('Target.getTargets');
  ({ sessionId } = await send('Target.attachToTarget', { targetId: targetInfos.find((t) => t.type === 'page').targetId, flatten: true }));
  const close = async () => {
    child.removeAllListeners('exit');
    const gone = new Promise((r) => child.once('exit', r));
    child.kill();
    await Promise.race([gone, sleep(3000)]);
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
  };
  return { send, on: (name, f) => hears.set(name, f), close };
}

// Finds what a step points at: a CSS selector, or text=Words. Runs in the page.
const FIND = `(sel) => {
  const seen = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && e.checkVisibility({ opacityProperty: true, visibilityProperty: true }); };
  if (!sel.startsWith('text=')) return [...document.querySelectorAll(sel)].find(seen);
  const words = sel.slice(5).replace(/\\s+/g, ' ').toLowerCase();
  return [...document.querySelectorAll('body *')].filter((e) => seen(e) && e.innerText?.replace(/\\s+/g, ' ').toLowerCase().includes(words)).at(-1);
}`;
const KEYS = { Enter: 13, Tab: 9, Escape: 27, Backspace: 8, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Space: 32 };
const MODIFIERS = { Alt: 1, Control: 2, Meta: 4, Shift: 8 };

async function run(tab, shots, out, trouble) {
  const { send } = tab;
  const js = async (expression, patience = PATIENCE) => {
    const late = sleep(patience).then(() => { throw new Error(`no answer in ${patience / 1000} seconds`); });
    const r = await Promise.race([send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }), late]);
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description?.split('\n')[0] || r.exceptionDetails.text);
    return r.result.value;
  };
  // Keep trying until it's true. The page may still be getting there.
  const until = async (look, why) => {
    const end = Date.now() + PATIENCE;
    for (let said = why; ; await sleep(50)) {
      try {
        const v = await look();
        if (v) return v;
      } catch (e) { said = e.message; }
      if (Date.now() > end) throw new Error(said);
    }
  };
  const go = async (to) => {
    const ready = new Promise((r) => tab.on('Page.loadEventFired', r));
    const r = await send('Page.navigate', { url: to });
    if (r.errorText) throw new Error(`couldn't open ${to}: ${r.errorText}`);
    await Promise.race([ready, sleep(PATIENCE).then(() => { throw new Error("the page didn't finish loading"); })]);
  };
  const press = async (combo) => {
    const parts = combo.split('+'), name = parts.pop() || '+', modifiers = parts.reduce((n, m) => n | (MODIFIERS[m] || 0), 0);
    const letter = name.length === 1, key = name === 'Space' ? ' ' : name;
    const code = letter && /[a-z]/i.test(name) ? `Key${name.toUpperCase()}` : letter && /\d/.test(name) ? `Digit${name}` : name;
    const e = { key, code, modifiers, windowsVirtualKeyCode: KEYS[name] || name.toUpperCase().charCodeAt(0) };
    const text = modifiers & 7 ? undefined : letter || key === ' ' ? key : name === 'Enter' ? '\r' : undefined;
    await send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', text, ...e });
    await sleep(60);
    await send('Input.dispatchKeyEvent', { type: 'keyUp', ...e });
  };
  const click = async (sel) => {
    const at = await until(() => js(`(() => { const e = (${FIND})(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
      const r = e.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2, top = document.elementFromPoint(x, y);
      if (!top || !(e.contains(top) || top.contains(e))) throw new Error('something else is on top of it');
      return { x, y }; })()`), "couldn't find it on the page");
    const mouse = (type, more) => send('Input.dispatchMouseEvent', { type, ...at, ...more });
    await mouse('mouseMoved');
    await mouse('mousePressed', { button: 'left', buttons: 1, clickCount: 1 });
    await sleep(80);
    await mouse('mouseReleased', { button: 'left', clickCount: 1 });
  };
  const shot = async (name) => {
    const { data } = await send('Page.captureScreenshot', { format: 'jpeg', quality: 85 });
    const file = join(shots.dir, `${view}-${name}.jpg`);
    writeFileSync(file, Buffer.from(data, 'base64'), { mode: 0o600 });
    return file;
  };
  const verbs = {
    wait: (v) => (/^\d+$/.test(v) ? sleep(Number(v)) : verbs.visible(v)),
    visible: (v) => until(() => js(`!!(${FIND})(${JSON.stringify(v)})`), "it isn't showing"),
    text: (v) => verbs.visible(`text=${v}`),
    expect: (v) => until(() => js(`(async () => !!(await (${v})))()`), 'it came out false'),
    eval: async (v) => out.push(`eval ${v} => ${String(await js(v)).slice(0, 600)}`),
    goto: async (v) => go(new URL(v, await js('location.href')).href),
    shot: async (v) => { shots.files.push(await shot(v)); },
    press, click,
  };
  let at = `open ${url}`;
  try {
    await go(url);
    for (at of steps) {
      const [, verb, rest] = at.match(/^(\S+)\s*([\s\S]*)$/) || [];
      if (!Object.hasOwn(verbs, verb) || !rest) throw new Error(`this browser knows ${Object.keys(verbs).join(', ')}`);
      await verbs[verb](rest);
      if (trouble.length) throw new Error(trouble[0]);
    }
    await sleep(400);
    at = 'the page itself';
    if (trouble.length) throw new Error(trouble[0]);
  } catch (e) {
    return [{ view, at, why: e.message, shot: await shot('fail').catch(() => '') }];
  }
  return [];
}

const say = (o) => process.stdout.write(`${JSON.stringify(o)}\n`);
if (!(width > 0 && height > 0 && url)) {
  say({ ok: false, error: 'node browser.mjs <url> <desktop|mobile|1440x900> "step" ...' });
  process.exit(2);
}
const profile = mkdtempSync(join(tmpdir(), 'artery-chrome-')), dir = mkdtempSync(join(tmpdir(), 'artery-shots-'));
let tab;
const tidy = async () => {
  await tab?.close();
  rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
};
for (const stop of ['SIGINT', 'SIGTERM']) process.on(stop, () => tidy().finally(() => process.exit(130)));
try {
  tab = await open(profile);
  const out = [], trouble = [], shots = { dir, files: [] };
  tab.on('Runtime.exceptionThrown', ({ exceptionDetails: d }) => trouble.push(`the page threw: ${d.exception?.description?.split('\n')[0] || d.text}`));
  tab.on('Log.entryAdded', ({ entry }) => entry.level === 'error' && !/favicon\.ico/.test(entry.url || '') && trouble.push(`${entry.text} ${entry.url || ''}`.trim()));
  tab.on('Runtime.consoleAPICalled', ({ type, args: said }) => type === 'error' && trouble.push(`the page logged an error: ${said.map((a) => a.value ?? a.description).join(' ').slice(0, 300)}`));
  await Promise.all(['Page', 'Runtime', 'Log'].map((d) => tab.send(`${d}.enable`)));
  await tab.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: phone ? 2 : 1, mobile: phone });
  if (phone) await tab.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  const fail = await run(tab, shots, out, trouble);
  say({ ok: !fail.length, browser: 'Chrome here', views: [view], fail, out, shots: shots.files });
  process.exitCode = fail.length ? 1 : 0;
} catch (e) {
  say({ ok: false, error: e.message });
  process.exitCode = 2;
} finally {
  await tidy();
}
process.exit();
