// Forger tutorial: a separate set of screens shown the first time someone plays (and any
// time from the menu). Page 1 teaches the three parts of a sword with flip-through
// examples; page 2 has the player strike an anvil to see each weapon whole. Once every
// weapon has been seen, the player starts their first round.
(() => {
  'use strict';

  const DONE_KEY = 'forger.tutorialDone';
  const G = () => window.ForgerGame;
  const FX = () => window.ForgerFX || { burst() {}, clang() {}, thunk() {}, tick() {}, shake() {} };

  const frame = document.getElementById('frame');
  const root = document.createElement('section');
  root.id = 'tutorial';
  root.setAttribute('aria-label', 'Tutorial');
  frame.appendChild(root);

  const chevron = (dir) => `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="${dir < 0 ? 'M13 3 L5 10 L13 17' : 'M7 3 L15 10 L7 17'}"/></svg>`;

  root.innerHTML = `
    <img class="scene" src="assets/tutorial-bg.jpg" alt="" draggable="false">
    <button class="t-btn t-skip" data-act="skip">Skip tutorial</button>
    <div class="t-page" data-page="parts">
      <h3 class="t-head">Welcome to Forger</h3>
      <p class="t-body t-p1">During the game you will see many different parts of a sword. Your task is to combine them together to score points if your combination is correct.</p>
      <p class="t-body t-p2">First, you have to understand the three categories of a sword. Use the arrows to flip through every part.</p>
      <div class="t-cols">
        ${['grip', 'guard', 'blade'].map((slot) => `
          <div class="t-col" data-slot="${slot}">
            <div class="t-label">${slot[0].toUpperCase() + slot.slice(1)}:</div>
            <div class="t-picker">
              <button class="t-arrow" data-act="prev" aria-label="Previous ${slot}">${chevron(-1)}</button>
              <div class="t-piece"><img alt="" draggable="false"></div>
              <button class="t-arrow" data-act="next" aria-label="Next ${slot}">${chevron(1)}</button>
            </div>
            <div class="t-name"></div>
          </div>`).join('')}
      </div>
      <button class="t-btn t-next" data-act="to-anvil">Next</button>
    </div>

    <div class="t-page" data-page="anvil">
      <h3 class="t-head">Meet the weapons</h3>
      <p class="t-body t-p1">Strike the anvil with your hammer to see each weapon in its true form. Keep striking to cycle through all of them.</p>
      <div class="t-sword"><img alt="" draggable="false"></div>
      <div class="t-plate">
        <div class="t-wname"></div>
        <div class="t-count">
          <button class="t-arrow" data-act="w-prev" aria-label="Previous weapon">${chevron(-1)}</button>
          <span class="t-num"></span>
          <button class="t-arrow" data-act="w-next" aria-label="Next weapon">${chevron(1)}</button>
        </div>
      </div>
      <div class="t-pill t-prompt">Strike the anvil!</div>
      <button class="t-btn t-back" data-act="to-parts">Back</button>
      <button class="t-btn t-next t-begin" data-act="begin">Begin round 1</button>
    </div>`;

  const $ = (s) => root.querySelector(s);
  const pages = { parts: $('[data-page="parts"]'), anvil: $('[data-page="anvil"]') };

  // ---------- Images of the parts and the whole weapons ----------
  // Pieces are drawn tip-up; long parts are turned on their side (tip to the right) so
  // they fit the sign.
  function rotateRight(src) {
    const c = document.createElement('canvas');
    c.width = src.height; c.height = src.width;
    const g = c.getContext('2d');
    g.translate(c.width, 0);
    g.rotate(Math.PI / 2);
    g.drawImage(src, 0, 0);
    return c;
  }

  // Assemble a weapon from its own blade, guard and grip (same fit as in the game)
  function composeSword(id) {
    const D = G().DEFS;
    const blade = D[`${id}:blade`], guard = D[`${id}:guard`], grip = D[`${id}:grip`];
    const parts = [];
    let bladeBase = 0, gripTop = 0;
    if (guard) {
      const [ax, bY, gY] = guard.anchor;
      const gy = -((bY + gY) / 2) * guard.h;
      bladeBase = gy + bY * guard.h;
      gripTop = gy + gY * guard.h;
      parts.push({ d: guard, x: -ax * guard.w, y: gy, z: 2 });
    }
    parts.push({ d: blade, x: -blade.w / 2, y: bladeBase - blade.h + 4, z: 1 });
    parts.push({ d: grip, x: -grip.w / 2, y: gripTop - 4, z: 1 });
    const x0 = Math.min(...parts.map((p) => p.x)), y0 = Math.min(...parts.map((p) => p.y));
    const x1 = Math.max(...parts.map((p) => p.x + p.d.w)), y1 = Math.max(...parts.map((p) => p.y + p.d.h));
    const c = document.createElement('canvas');
    c.width = Math.ceil(x1 - x0); c.height = Math.ceil(y1 - y0);
    const g = c.getContext('2d');
    parts.sort((a, b) => a.z - b.z).forEach((p) => g.drawImage(p.d.canvas, p.x - x0, p.y - y0));
    return rotateRight(c);
  }

  let built = null;
  function build() {
    if (built) return built;
    built = (async () => {
      await G().prepare();
      const D = G().DEFS;
      const lists = {};
      for (const slot of ['grip', 'guard', 'blade']) {
        lists[slot] = G().SWORDS.filter((s) => D[`${s.id}:${slot}`]).map((s) => {
          const d = D[`${s.id}:${slot}`];
          return { name: s.name, url: slot === 'guard' ? d.url : rotateRight(d.canvas).toDataURL() };
        });
      }
      const weapons = G().SWORDS.map((s) => ({ name: s.name, url: composeSword(s.id).toDataURL() }));
      return { lists, weapons };
    })();
    return built;
  }

  // ---------- State ----------
  const idx = { grip: 0, guard: 0, blade: 0 };
  let weapon = -1;          // -1 until the first strike
  let seen = new Set();
  let data = null;
  let page = '';

  function showPart(slot, dir = 0) {
    const list = data.lists[slot];
    idx[slot] = (idx[slot] + dir + list.length) % list.length;
    const col = $(`.t-col[data-slot="${slot}"]`);
    const img = col.querySelector('img');
    img.src = list[idx[slot]].url;
    img.alt = `${list[idx[slot]].name} ${slot}`;
    col.querySelector('.t-name').textContent = list[idx[slot]].name;
    if (dir) img.animate([{ opacity: 0, translate: `${dir * 12}% 0` }, { opacity: 1, translate: '0 0' }], { duration: 260, easing: 'ease-out' });
  }

  function showWeapon(dir) {
    const n = data.weapons.length;
    weapon = weapon < 0 ? 0 : (weapon + dir + n) % n;
    seen.add(weapon);
    const w = data.weapons[weapon];
    const img = $('.t-sword img');
    img.src = w.url;
    img.alt = w.name;
    $('.t-wname').textContent = w.name;
    $('.t-num').textContent = `${weapon + 1} / ${n}`;
    root.classList.add('has-weapon');
    img.animate([
      { opacity: 0, translate: '0 -60%', rotate: `${dir < 0 ? 4 : -4}deg` },
      { opacity: 1, translate: '0 4%', rotate: '0deg', offset: 0.7 },
      { opacity: 1, translate: '0 0' },
    ], { duration: 380, easing: 'cubic-bezier(.3,.7,.4,1)' });
    $('.t-plate').animate([{ opacity: 0, translate: '-1.5cqw -50%' }, { opacity: 1, translate: '0 -50%' }], { duration: 300, easing: 'ease-out' });
    if (seen.size === n && !root.classList.contains('all-seen')) {
      root.classList.add('all-seen');
      $('.t-prompt').textContent = 'You have seen every weapon. Time to forge!';
    } else if (!root.classList.contains('all-seen')) {
      $('.t-prompt').textContent = `Strike again for the next weapon (${seen.size} of ${n} seen)`;
    }
  }

  function strike(cx, cy) {
    const fx = FX();
    const r = $('.t-sword').getBoundingClientRect();
    fx.clang(0.35, 1);
    fx.burst(cx ?? r.left + r.width / 2, cy ?? r.top + r.height / 2, 50, 700);
    root.querySelector('.scene').animate([{ translate: '0 0' }, { translate: '0 .5%' }, { translate: '0 -.25%' }, { translate: '0 0' }], { duration: 220 });
    showWeapon(1);
  }

  function goto(name) {
    page = name;
    root.dataset.page = name;
    for (const [k, el] of Object.entries(pages)) el.classList.toggle('on', k === name);
  }

  async function open() {
    G().stop();
    root.classList.add('show', 'loading');
    goto('parts');
    data = await build();
    root.classList.remove('loading', 'has-weapon', 'all-seen');
    weapon = -1;
    seen = new Set();
    $('.t-prompt').textContent = 'Strike the anvil!';
    ['grip', 'guard', 'blade'].forEach((s) => showPart(s));
  }

  function close() {
    root.classList.remove('show');
    page = '';
    try { localStorage.setItem(DONE_KEY, '1'); } catch (e) {}
  }

  // ---------- Input ----------
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || !data) return;
    const fx = FX();
    fx.burst(e.clientX, e.clientY, 14, 320);
    fx.clang(0.16, 1.3);
    const slot = b.closest('.t-col')?.dataset.slot;
    switch (b.dataset.act) {
      case 'prev': showPart(slot, -1); break;
      case 'next': showPart(slot, 1); break;
      case 'w-prev': if (weapon >= 0) showWeapon(-1); break;
      case 'w-next': showWeapon(1); break;
      case 'to-anvil': goto('anvil'); break;
      case 'to-parts': goto('parts'); break;
      case 'begin': close(); G().startSolo(); break;
      case 'skip': close(); window.dispatchEvent(new Event('forger:menu')); break;
    }
  });

  // Hitting a part on page 1 flips it to the next one; striking anywhere on the anvil
  // page (outside the buttons) hits the anvil in the tutorial art.
  root.addEventListener('pointerdown', (e) => {
    if (!data || e.button !== 0 || e.target.closest('button')) return;
    if (page === 'parts') {
      const col = e.target.closest('.t-piece') && e.target.closest('.t-col');
      if (col) {
        FX().clang(0.2, 1.2);
        FX().burst(e.clientX, e.clientY, 18, 380);
        showPart(col.dataset.slot, 1);
      }
    } else if (page === 'anvil') {
      strike(e.clientX, e.clientY);
    }
  });

  addEventListener('keydown', (e) => {
    if (page !== 'anvil') return;
    if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); strike(); }
    else if (e.key === 'ArrowLeft' && weapon >= 0) showWeapon(-1);
    else if (e.key === 'ArrowRight') showWeapon(1);
  });

  window.addEventListener('forger:tutorial', open);

  let done = false;
  try { done = localStorage.getItem(DONE_KEY) === '1'; } catch (e) {}
  window.ForgerTutorial = {
    open,
    get done() { try { return localStorage.getItem(DONE_KEY) === '1'; } catch (e) { return done; } },
  };
})();
