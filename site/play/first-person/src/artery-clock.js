// The fixed simulation clock. The game steps the same number of times for the same stretch of time
// at 30, 60 or 144 frames a second, and each input lands on the tick its timestamp belongs to.
//
//   const clock = new ArteryFixedClock();
//   addEventListener('mousedown', (e) => clock.input('fire', [], e.timeStamp));
//   function frame(now) {
//     clock.advance(now, (tick, inputs) => sim.step(inputs));
//     draw(sim, clock.alpha);   // alpha only blends drawing, never the simulation
//   }

export class ArteryFixedClock {
  // maxCatchUpMs bounds the work after a stall. Time past it is dropped and counted in droppedMs.
  constructor({ hz = 60, maxCatchUpMs = 250 } = {}) {
    if (!(hz > 0) || !(maxCatchUpMs * hz >= 1000)) throw new RangeError('The clock needs a rate, and room to catch up by at least one tick');
    this.hz = hz;
    this.stepMs = 1000 / hz;
    this.maxTicks = Math.floor(maxCatchUpMs * hz / 1000 + 1e-6);
    this._rate = 1;
    this._queue = [];
    this._batch = [];
    this._runs = 0; // counts resets, so a run that ends inside step() doesn't carry on into the next
    this.reset();
  }

  // Start over at tick zero. Without a time, the first advance() sets it. Fine to call from step().
  reset(nowMs = null) {
    this._runs++;
    this.tick = 0;
    this.alpha = 0;
    this.droppedMs = 0;
    this.paused = false;
    this._queue.length = 0;
    this._origin = nowMs;
    this._originTick = 0;
    this._now = nowMs;
  }

  // Queue something the player did. Pass the event's own timeStamp, not the time you handled it.
  // Ignored while paused, so a click on the pause menu never fires a gun.
  input(name, args = [], atMs = this._now ?? 0) {
    if (this.paused) return false;
    const entry = { name, args, at: atMs };
    let i = this._queue.length;
    while (i && this._queue[i - 1].at > atMs) i--;
    this._queue.splice(i, 0, entry);
    return true;
  }

  // Run every tick that's due and return how many ran. `step(tick, inputs)` gets the number of the
  // tick it's running, from 0, and the inputs that belong to it. Read inputs before returning,
  // the array is reused.
  advance(nowMs, step) {
    this._now = nowMs;
    if (this.paused) return 0;
    this._origin ??= nowMs;
    const passed = () => (nowMs - this._origin) * this._rate / this.stepMs + 1e-6;
    let due = this._originTick + Math.floor(passed());
    const late = due - this.tick - this.maxTicks;
    if (late > 0) {
      this._origin += late * this.stepMs / this._rate;
      this.droppedMs += late * this.stepMs;
      due -= late;
    }
    let ran = 0;
    const run = this._runs;
    while (this.tick < due && !this.paused) {
      const dueAt = this._origin + (this.tick + 1 - this._originTick) * this.stepMs / this._rate + 1e-6;
      this._batch.length = 0;
      while (this._queue.length && this._queue[0].at <= dueAt) this._batch.push(this._queue.shift());
      const tick = this.tick++;
      ran++;
      step(tick, this._batch);
      if (this._runs !== run) return ran;
    }
    this.alpha = this.paused ? 0 : Math.max(0, Math.min(1, passed() - (this.tick - this._originTick)));
    return ran;
  }

  // Safe to call from inside step(): the clock stops on that tick. Let go of held keys when you pause.
  pause() {
    this.paused = true;
  }

  resume(nowMs) {
    if (!this.paused) return;
    this.paused = false;
    this._rebase(nowMs);
  }

  // Slow motion or fast forward. Ticks keep their length, they just come slower or faster.
  setRate(rate, nowMs = this._now) {
    if (!(rate > 0)) throw new RangeError('Use pause() to stop the clock');
    if (rate === this._rate) return;
    if (this._origin !== null) this._rebase(nowMs - this.alpha * this.stepMs / rate);
    this._rate = rate;
  }

  _rebase(nowMs) {
    this._origin = nowMs;
    this._originTick = this.tick;
    this._now = nowMs;
  }
}
