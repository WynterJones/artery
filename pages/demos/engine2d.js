// The 2D engine, live. This is the side-scroller starter playing itself, drawn by the same Engine2D,
// with the rooms, the weather, the water and the light on the outside.
import { ArteryFixedClock } from '/play/side-scroller/src/artery-clock.js';
import { Autoplay, drive } from '/play/side-scroller/game/autoplay.js';
import { Game } from '/play/side-scroller/game/game.js';
import { View } from '/play/side-scroller/game/view.js';

const TIMES = {
  night: { ambient: [0.27, 0.29, 0.45], haze: 0.07, tint: [1, 1, 1.03], say: 'Moonlight. The lamps do the rest.' },
  dark: { ambient: [0.05, 0.055, 0.09], haze: 0.09, tint: [1, 1, 1], say: 'Pitch dark. You only see what a lamp reaches.' },
  dusk: { ambient: [0.78, 0.55, 0.56], haze: 0.05, tint: [1.06, 0.97, 0.94], say: 'Dusk. The lamps hardly show.' },
};
const PLACES = { yard: 0, cistern: 1 };
const HELD = [1, 0.8, 0.5];
const STILL = 'Your device asks for less motion, so the rain isn’t drawn.';

export async function start(canvas, { calm }) {
  const view = new View(canvas, { calm }), { engine } = view, { light, fx } = engine;
  const clock = new ArteryFixedClock({ maxCatchUpMs: 120 }), bot = new Autoplay();
  let game, from = 0, time = 'night', rain = true, water = true, lamps = true, shadows = true, held = null, bed = null, now = 0, pointer = null, still = calm;

  const fresh = () => { game = new Game({ seed: 7, from, on: (what, x, y, who) => view.event(what, x, y, who) }); game.lamp = true; view.before(game); view.step(0, game); dress(); };
  // It pours in the yard and leaks through the roof of the cellar
  const sky = () => { fx.weather = !rain ? null : game.room.level.moon ? { kind: 'rain', amount: 110, wind: 26 } : { kind: 'rain', amount: 14, wind: 0 }; };
  // The game sets up its own weather and light when it walks into a room. This puts the switches back on top.
  const dress = () => {
    const look = TIMES[time], { room } = game;
    Object.assign(light, { ambient: [...look.ambient], haze: look.haze, tint: [...look.tint] });
    sky();
    // The yard has no water of its own, so here it fills the pits
    bed = { y: (room.level.water || 13.6) * room.tiles.size, h: 70, tint: [0.1, 0.5, 0.58], ripple: 1.6, reflect: 0.36, pools: true };
    light.water = water ? bed : null;
    for (const l of [...view.fires, ...view.pots]) l.on = lamps;
    held = light.lamp({ x: 0, y: 0, radius: 150, color: HELD, power: 1.25, z: 34, flicker: 0.06, on: !!pointer });
    for (const l of light.lamps) l.shadows = shadows;
  };
  const place = (e) => {
    const r = canvas.getBoundingClientRect(), { stage } = engine;
    pointer = { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
    return { x: stage.camera.x + pointer.x * stage.viewW, y: stage.camera.y + pointer.y * stage.viewH };
  };
  canvas.addEventListener('pointermove', place);
  canvas.addEventListener('pointerleave', () => { pointer = null; });
  canvas.addEventListener('pointerdown', (e) => {
    const at = place(e);
    light.shock(at.x, at.y, { size: 150, power: 6 });
    light.burst(at.x, at.y, { radius: 190, color: [1, 0.66, 0.3], power: 1.5, seconds: 0.5, shadows });
    fx.emit('spark', at.x, at.y, 16);
    fx.emit('ember', at.x, at.y, 10, { area: 14 });
    engine.shove(0, 2, 0.25);
  });

  const actions = {
    time(to) { time = to; Object.assign(light, { ambient: [...TIMES[to].ambient], haze: TIMES[to].haze, tint: [...TIMES[to].tint] }); return TIMES[to].say; },
    place(to) { from = PLACES[to]; fresh(); return to === 'yard' ? 'Out in the yard, in the rain.' : 'Down in the cellar, where the lamps are all you’ve got.'; },
    rain(on) { rain = on; sky(); return on && still ? STILL : !on ? 'The rain stopped.' : game.room.level.moon ? 'Rain, and it splashes where it lands.' : 'It’s coming through the roof.'; },
    water(on) { water = on; light.water = on ? bed : null; return !on ? 'No water.' : game.room.level.water ? 'Water, with the room reflected in it.' : 'The pits fill up with water.'; },
    lamps(on) { lamps = on; for (const l of [...view.fires, ...view.pots]) l.on = on; return on ? 'The lamps are lit.' : 'The lamps are out. Only the lantern is left.'; },
    shadows(on) { shadows = on; for (const l of light.lamps) l.shadows = on; return on ? 'Walls block the light.' : 'Light goes straight through walls.'; },
    glow(on) { light.bloom = on ? 0.45 : 0; return on ? 'Bright things glow.' : 'No glow.'; },
    again() { fresh(); return 'Back to the start.'; },
  };
  fresh();

  return {
    engine, actions, view,
    get state() { return { x: game.hero.x, room: game.at, time, rain, water, lamps, pointer: !!pointer, phase: game.phase }; },
    hint: calm ? STILL : undefined,
    calm: (on) => { still = on; view.calm(on); },
    step(dt) {
      now += dt * 1000;
      clock.advance(now, () => {
        view.before(game);
        drive(bot, game, (what, ...input) => (what === 'hold' ? game.hold(...input) : game.press(what)));
        game.step();
        if (game.over) fresh();
        view.step(1 / 60, game);
        if (!light.lamps.includes(held)) dress();
      });
      const { stage } = engine;
      held.on = !!pointer;
      if (pointer) held.x = stage.camera.x + pointer.x * stage.viewW, held.y = stage.camera.y + pointer.y * stage.viewH;
      view.draw(game, dt, clock.alpha);
      clock.setRate(view.rate, now);
    },
  };
}
