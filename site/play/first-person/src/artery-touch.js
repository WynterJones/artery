// On-screen controls. The twin sticks drive vehicles, and the action deck gives every action in the
// current map its own button, so nothing on the keyboard is missing on a phone.

const CSS = `
  .art-ts-deck {
    position: fixed; left: 16px; right: 16px; bottom: var(--artery-touch-bottom, 84px);
    display: none; justify-content: space-between; align-items: flex-end;
    pointer-events: none; z-index: 48; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none;
  }
  .art-ts-deck.is-visible { display: flex; }
  .art-ts-pad {
    width: 112px; height: 112px; border-radius: 50%;
    background: radial-gradient(circle, rgba(24,30,40,0.72) 0%, rgba(10,13,18,0.88) 100%);
    border: 2px solid rgba(196, 152, 68, 0.55);
    box-shadow: inset 0 0 14px rgba(0,0,0,0.8), 0 6px 18px rgba(0,0,0,0.55);
    position: relative; pointer-events: auto; touch-action: none;
  }
  .art-ts-knob {
    width: 44px; height: 44px; border-radius: 50%;
    position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%);
    background: radial-gradient(circle at 35% 35%, #fbbf24, #b45309);
    border: 2px solid #fef3c7; box-shadow: 0 3px 10px rgba(0,0,0,0.7);
    pointer-events: none;
  }
  .art-ts-lbl {
    position: absolute; bottom: -18px; left: 0; right: 0; text-align: center;
    font: 700 9px/1 "Chakra Petch", monospace; letter-spacing: 0.08em;
    color: rgba(241, 245, 249, 0.78); text-transform: uppercase;
  }
  .art-ts-right { display: flex; align-items: flex-end; gap: 10px; pointer-events: none; }
  .art-ts-btns { display: flex; flex-direction: column; gap: 8px; pointer-events: auto; }
  .art-ts-btn {
    min-width: 68px; height: 44px; padding: 0 10px;
    background: linear-gradient(180deg, #27303f 0%, #141923 100%);
    border: 1.5px solid rgba(251, 191, 36, 0.65); color: #fef3c7;
    font: 700 10px/1 "Chakra Petch", monospace; letter-spacing: 0.08em;
    clip-path: polygon(7px 0, 100% 0, 100% calc(100% - 7px), calc(100% - 7px) 100%, 0 100%, 0 7px);
    touch-action: none; cursor: pointer;
  }
  .art-ts-btn.is-held { background: linear-gradient(180deg, #d97706 0%, #92400e 100%); color: #fff; }
  .art-ts-grid {
    display: flex; flex-flow: row-reverse wrap-reverse; justify-content: flex-start; gap: 6px; width: 186px;
    pointer-events: none;
  }
  .art-ts-grid .art-ts-btn { min-width: 0; width: 58px; padding: 0 2px; pointer-events: auto; }
`;

function styles() {
  if (document.getElementById('artery-twinstick-css')) return;
  const st = document.createElement('style');
  st.id = 'artery-twinstick-css';
  st.textContent = CSS;
  document.head.appendChild(st);
}

const stickHtml = (side, label) => `
  <div class="art-ts-pad" data-stick="${side}">
    <div class="art-ts-knob"></div>
    <span class="art-ts-lbl">${label}</span>
  </div>`;

function bindStick(input, pad, stick, fires) {
  const knob = pad.querySelector('.art-ts-knob');
  const radius = 38;
  const update = (e) => {
    const dx = e.clientX - stick.ox, dy = e.clientY - stick.oy;
    const dist = Math.hypot(dx, dy) || 1, reach = Math.min(radius, dist);
    stick.x = (dx / dist) * (reach / radius);
    stick.y = (dy / dist) * (reach / radius);
    stick.mag = reach / radius;
    knob.style.transform = `translate(calc(-50% + ${(stick.x * radius).toFixed(1)}px), calc(-50% + ${(stick.y * radius).toFixed(1)}px))`;
    if (fires) input.holdTouch('confirm', stick.mag > 0.35, e.timeStamp);
  };
  pad.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    pad.setPointerCapture(e.pointerId);
    const rect = pad.getBoundingClientRect();
    stick.active = true;
    stick.pointerId = e.pointerId;
    stick.ox = rect.left + rect.width / 2;
    stick.oy = rect.top + rect.height / 2;
    input._setDevice('touch');
    update(e);
  });
  pad.addEventListener('pointermove', (e) => {
    if (stick.active && e.pointerId === stick.pointerId) update(e);
  });
  const release = (e) => {
    if (!stick.active || e.pointerId !== stick.pointerId) return;
    Object.assign(stick, { active: false, pointerId: -1, x: 0, y: 0, mag: 0 });
    knob.style.transform = 'translate(-50%, -50%)';
    if (fires) input.holdTouch('confirm', false, e.timeStamp);
  };
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) pad.addEventListener(name, release);
}

function bindButton(input, btn, name, mode) {
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    input._setDevice('touch');
    if (mode === 'toggle') {
      input.holdTouch(name, !input.touchHolds(name), e.timeStamp);
      return;
    }
    // The finger can slide off without letting go of the trigger
    btn.setPointerCapture?.(e.pointerId);
    input.holdTouch(name, true, e.timeStamp);
  });
  if (mode === 'toggle') return;
  const up = (e) => input.holdTouch(name, false, e.timeStamp);
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) btn.addEventListener(event, up);
}

// For a button of your own, like Pause. A click never comes from a second finger while the first is on
// the stick, so touches count when they land. The mouse and keyboard still click.
export function onPress(btn, fn) {
  let landed = false;
  btn.addEventListener('pointerdown', (e) => {
    landed = e.pointerType === 'touch';
    if (landed) fn(e);
  });
  // The click that follows a touch has already been counted. One from the keyboard has no detail.
  btn.addEventListener('click', (e) => {
    if (!landed || !e.detail) fn(e);
    landed = false;
  });
}

export function mountTwinStick(input, container) {
  styles();
  const deck = document.createElement('div');
  deck.className = 'art-ts-deck';
  deck.innerHTML = `
    ${stickHtml('left', 'DRIVE')}
    <div class="art-ts-right">
      <div class="art-ts-btns">
        <button type="button" class="art-ts-btn" data-ts-act="boost">NITRO</button>
        <button type="button" class="art-ts-btn" data-ts-act="ability">SALVO</button>
      </div>
      ${stickHtml('right', 'TURRET · FIRE')}
    </div>`;
  container.appendChild(deck);
  bindStick(input, deck.querySelector('[data-stick="left"]'), input._touchLeft, false);
  bindStick(input, deck.querySelector('[data-stick="right"]'), input._touchRight, true);
  for (const btn of deck.querySelectorAll('[data-ts-act]')) bindButton(input, btn, btn.dataset.tsAct, 'hold');
  return deck;
}

// One stick to walk, and a button for every action in the map with a touch mode. The first action
// sits under the right thumb and the rest fill leftward and up. Looking around stays with the game,
// which reads drags on the open screen.
export function mountActionDeck(input, container, map) {
  styles();
  const deck = document.createElement('div');
  deck.className = 'art-ts-deck art-ts-actions';
  deck.innerHTML = `${stickHtml('left', 'MOVE')}<div class="art-ts-grid"></div>`;
  bindStick(input, deck.querySelector('[data-stick="left"]'), input._touchLeft, false);
  const grid = deck.querySelector('.art-ts-grid');
  for (const name of map.names) {
    const a = map.actions[name];
    if (!a.touch) continue;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'art-ts-btn';
    btn.dataset.tsAct = name;
    btn.textContent = a.touchLabel;
    btn.setAttribute('aria-label', a.label);
    if (a.touch === 'toggle') btn.setAttribute('aria-pressed', 'false');
    bindButton(input, btn, name, a.touch);
    grid.appendChild(btn);
  }
  container.appendChild(deck);
  return deck;
}
