// What every live demo on the site shares: it waits for a press, runs only while it's on screen, and says so
// when it can't start. The demos themselves are ordinary games made with Artery's engines.

const calm = matchMedia('(prefers-reduced-motion: reduce)');

/** A demo's `start(canvas, { calm, tell })` gives back `{ step(dt), resize?(), calm?(on), actions }`. Buttons name an action with `data-do`. */
function demo(shell, start) {
  const canvas = shell.querySelector('canvas'), go = shell.querySelector('[data-start]'), say = shell.querySelector('[data-say]');
  const controls = shell.querySelector('.demo-controls'), buttons = [...shell.querySelectorAll('[data-do]')];
  const hint = say?.textContent;
  let run = null, seen = true, last = 0, asked = 0;

  const tick = (now) => {
    asked = 0;
    const dt = Math.min(0.05, (now - last) / 1000 || 0);
    last = now;
    run.step(dt);
    wake();
  };
  const wake = () => { if (run && seen && !document.hidden && !asked) asked = requestAnimationFrame(tick); };
  const rest = () => { cancelAnimationFrame(asked); asked = 0; last = performance.now(); };

  const tell = (text) => { if (say && typeof text === 'string') say.textContent = text; };
  const press = (b) => {
    const { do: name, value } = b.dataset;
    if (b.hasAttribute('aria-pressed')) {
      if (value === undefined) b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true'));
      else for (const o of buttons) if (o.dataset.do === name) o.setAttribute('aria-pressed', String(o === b));
    }
    Promise.resolve(run.actions[name]?.(value ?? b.getAttribute('aria-pressed') === 'true', b)).then(tell, (e) => { console.warn(e); tell('That didn’t load. Try it again.'); });
  };
  for (const b of buttons) b.addEventListener('click', () => run && press(b));

  new IntersectionObserver((all) => { seen = all.at(-1).isIntersecting; if (seen) { last = performance.now(); wake(); } else rest(); }).observe(canvas);
  document.addEventListener('visibilitychange', () => (document.hidden ? rest() : (last = performance.now(), wake())));
  new ResizeObserver(() => run?.resize?.()).observe(canvas);

  const open = async () => {
    if (shell.dataset.state === 'loading') return;
    shell.dataset.state = 'loading';
    go.setAttribute('aria-disabled', 'true');
    go.textContent = 'Loading';
    tell('Loading the demo.');
    try {
      if (!document.createElement('canvas').getContext('webgl2')) throw new Error('WebGL2 is off');
      run = await start(canvas, { calm: calm.matches, tell });
      for (const p of (shell.dataset.preset || '').split(' ').filter(Boolean)) {
        const [name, value] = p.split(':');
        run.actions[name](/^(on|off)$/.test(value) ? value === 'on' : value);
      }
      shell.dataset.state = 'on';
      controls.inert = false;
      tell(run.hint ?? hint);
      // Loading takes a moment. Don't pull the keys back from somebody who has moved on.
      if (seen && [go, document.body].includes(document.activeElement)) canvas.focus({ preventScroll: true });
      last = performance.now();
      wake();
    } catch (e) {
      console.warn('The demo could not start', e);
      run = null;
      shell.dataset.state = 'failed';
      go.removeAttribute('aria-disabled');
      go.textContent = 'Try again';
      tell('This demo needs WebGL2. Your browser has it turned off, or the files didn’t arrive. If trying again doesn’t help, reload the page.');
    }
  };
  go.addEventListener('click', open);
  calm.addEventListener('change', () => run?.calm?.(calm.matches));
  controls.inert = true;
  // Tests read this, and nothing on the page does
  Object.defineProperty(shell, 'demo', { get: () => run });
}

/** Looking and turning by dragging. Sideways only on a touch screen, so the page still scrolls. */
export function drag(canvas, turn) {
  let from = null;
  canvas.addEventListener('pointerdown', (e) => { from = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => {
    if (!from) return;
    turn((e.clientX - from.x) / canvas.clientWidth, (e.clientY - from.y) / canvas.clientHeight);
    from.x = e.clientX, from.y = e.clientY;
  });
  for (const end of ['pointerup', 'pointercancel']) canvas.addEventListener(end, () => { from = null; });
  canvas.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return; // the browser's own shortcuts
    const way = { ArrowLeft: [-0.05, 0], ArrowRight: [0.05, 0], ArrowUp: [0, -0.05], ArrowDown: [0, 0.05] }[e.key];
    if (way) { e.preventDefault(); turn(...way); }
  });
}

// Nothing heavy is fetched until somebody presses start
const demos = { engine3d: () => import('./engine3d.js'), engine2d: () => import('./engine2d.js'), minds: () => import('./minds.js') };
for (const shell of document.querySelectorAll('[data-demo]')) demo(shell, async (...a) => (await demos[shell.dataset.demo]()).start(...a));
