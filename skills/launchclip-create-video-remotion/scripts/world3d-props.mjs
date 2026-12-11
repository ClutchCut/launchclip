// Props drawn in light and the mascot for the hardware world's road (path-plan.mjs plans both).
// A prop is an outline icon or word on a sprite that stands on the floor: it rises out of the floor
// while its lines draw themselves on, flares once and settles. The mascot is the pixel host
// (ui-host.mjs, the same grid the 2D scenes draw) on a sprite in crisp cells, riding the road where
// the camera looks (lwPathS). Frame-pure, like world3d.mjs; inlined into the page with it.

import {lwCanvas, lwHash, lwInOut, lwOut, lwSpan, lwRadialTexture} from './world3d.mjs';
import {lwPathAt, lwPathS} from './world3d-path.mjs';
import {uiHostGrid, uiHostMix} from './ui-host.mjs';

/** Build the props. → update(t). */
function lwProps(THREE, scene, plan) {
  const W = 256, H = 320, PW = 512, PH = 640;
  const items = plan.props.map((pr) => {
    const c = pr.panel ? lwCanvas(PW, PH) : lwCanvas(W, H), tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({map: tex, color: new THREE.Color(pr.color), transparent: true, depthWrite: false, toneMapped: false}));
    // Stood on its bottom edge, so it rises out of the floor (which hides what is still below it).
    sprite.center.set(0.5, 0);
    sprite.position.set(pr.pos[0], 0, pr.pos[2]);
    scene.add(sprite);
    // A panel redraws every frame while something in it is still building; after that it holds.
    const P = pr.panel, busy = P ? Math.max(pr.t + 0.6, ...P.lines.map(l => l.t + l.dur + 0.6), P.stamp ? P.stamp.t + 0.4 : 0, P.pill ? P.pill.t + 0.4 : 0) : 0;
    return {pr, sprite, ctx: c.getContext('2d'), tex, drawn: -1, busy};
  });
  // Text shrunk to fit a width, from a size down to a floor.
  const fit = (ctx, text, w, size, weight, face) => { let px = size; ctx.font = `${weight} ${px}px ${face}`; while (px > 20 && ctx.measureText(text).width > w) { px -= 2; ctx.font = `${weight} ${px}px ${face}`; } return px; };
  // A panel at t: a near-black card (it hides whatever is behind it) whose edge draws on in its colour, then an icon,
  // a title, lines that build in one by one (numbered, ticked, crossed or typed), a stamp that lands and a pill.
  const drawPanel = (it, t) => {
    const {ctx, pr} = it, P = pr.panel, k = lwOut(lwSpan(t, pr.t, 0.6)), face = plan.display, pad = 34;
    ctx.clearRect(0, 0, PW, PH);
    const card = () => { ctx.beginPath(); ctx.roundRect(8, 8, PW - 16, PH - 16, 34); };
    ctx.globalAlpha = k; card(); ctx.fillStyle = 'rgba(7,8,11,0.95)'; ctx.fill(); ctx.globalAlpha = 1;
    ctx.save(); card(); ctx.strokeStyle = pr.color; ctx.lineWidth = 6; ctx.shadowColor = pr.color; ctx.shadowBlur = 22;
    ctx.setLineDash(k >= 1 ? [] : [Math.max(0.01, 2200 * k), 2200]); ctx.stroke(); ctx.restore();
    const show = lwSpan(t, pr.t + 0.25, 0.35);
    let y = pad + 10;
    ctx.globalAlpha = show; ctx.textBaseline = 'middle';
    if (pr.d) {
      const s = P.title || P.lines.length ? 110 : 260;
      ctx.save(); ctx.translate((PW - s) / 2, y); ctx.scale(s / 24, s / 24); ctx.strokeStyle = pr.color; ctx.lineWidth = 1.6; ctx.lineCap = ctx.lineJoin = 'round'; ctx.stroke(new Path2D(pr.d)); ctx.restore();
      y += s + 24;
    }
    if (P.title) {
      ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center';
      const px = fit(ctx, P.title.toUpperCase(), PW - pad * 2, 50, 800, face);
      ctx.fillText(P.title.toUpperCase(), PW / 2, y + px / 2); y += px + 18;
      ctx.fillStyle = pr.color; ctx.fillRect(pad, y, PW - pad * 2, 4); y += 30;
    }
    ctx.globalAlpha = 1;
    // The lines sit in the middle of the room left under the title, so a short list never leaves the card half empty.
    const room = PH - y - (P.pill ? 96 : 34), step = Math.min(96, room / Math.max(1, P.lines.length));
    y += (room - step * P.lines.length) / 2;
    P.lines.forEach((ln, i) => {
      const u = lwSpan(t, ln.t, ln.dur), cy = y + step * (i + 0.5), col = ln.color || pr.color, typed = P.style === 'type';
      // A line still to come is a faint slot (its number ringed in outline), so the card arrives full and fills in.
      if (u <= 0) {
        ctx.globalAlpha = 0.16 * show; ctx.strokeStyle = ctx.fillStyle = '#ffffff'; ctx.lineWidth = 4;
        let sx = pad;
        if (ln.mark !== 'none') { const r = Math.min(26, step * 0.34); ctx.beginPath(); ctx.arc(sx + r, cy, r, 0, Math.PI * 2); ctx.stroke(); sx += r * 2 + 18; }
        ctx.beginPath(); ctx.roundRect(sx, cy - 9, (PW - pad - sx) * (0.5 + 0.35 * ((i * 7) % 3) / 2), 18, 9); ctx.fill();
        ctx.globalAlpha = 1;
        return;
      }
      ctx.globalAlpha = typed ? 1 : lwOut(u);
      const dx = typed ? 0 : 26 * (1 - lwOut(u));
      let x = pad + dx;
      if (ln.mark !== 'none') {
        const r = Math.min(26, step * 0.34), mx = x + r;
        ctx.save(); ctx.strokeStyle = ctx.fillStyle = col; ctx.lineWidth = 5; ctx.lineCap = ctx.lineJoin = 'round';
        if (ln.mark === 'num') { ctx.beginPath(); ctx.arc(mx, cy, r, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#07080b'; ctx.textAlign = 'center'; ctx.font = `800 ${Math.round(r * 1.2)}px ${face}`; ctx.fillText(String(i + 1), mx, cy + 2); }
        else if (ln.mark === 'check') { ctx.beginPath(); ctx.moveTo(mx - r * 0.7, cy); ctx.lineTo(mx - r * 0.15, cy + r * 0.55); ctx.lineTo(mx + r * 0.8, cy - r * 0.6); ctx.stroke(); }
        else if (ln.mark === 'cross') { ctx.beginPath(); ctx.moveTo(mx - r * 0.6, cy - r * 0.6); ctx.lineTo(mx + r * 0.6, cy + r * 0.6); ctx.moveTo(mx + r * 0.6, cy - r * 0.6); ctx.lineTo(mx - r * 0.6, cy + r * 0.6); ctx.stroke(); }
        else { ctx.beginPath(); ctx.arc(mx, cy, r * 0.35, 0, Math.PI * 2); ctx.fill(); }
        ctx.restore();
        x += r * 2 + 18;
      }
      const shown = typed ? ln.text.slice(0, Math.ceil(ln.text.length * u)) : ln.text;
      ctx.fillStyle = '#ffffff'; ctx.textAlign = 'left';
      const px = fit(ctx, ln.text, PW - pad - x, Math.min(48, Math.round(step * 0.55)), 700, face);
      ctx.fillText(shown, x, cy + 2);
      // The caret blinks while a line types and on the last typed line for a moment after.
      if (typed && t < ln.t + ln.dur + 0.5 && Math.floor(t * 4) % 2 === 0) { ctx.fillStyle = pr.color; ctx.fillRect(x + ctx.measureText(shown).width + 4, cy - px * 0.45, 4, px * 0.9); }
      ctx.globalAlpha = 1;
    });
    if (P.pill && t >= P.pill.t) {
      const u = lwOut(lwSpan(t, P.pill.t, 0.3)), txt = P.pill.text.toUpperCase();
      ctx.globalAlpha = u; const px = fit(ctx, txt, PW - pad * 4, 30, 800, face), w = ctx.measureText(txt).width + 44;
      ctx.beginPath(); ctx.roundRect((PW - w) / 2, PH - 82 + 10 * (1 - u), w, px + 22, (px + 22) / 2); ctx.fillStyle = P.pill.color; ctx.fill();
      ctx.fillStyle = '#07080b'; ctx.textAlign = 'center'; ctx.fillText(txt, PW / 2, PH - 82 + 10 * (1 - u) + (px + 22) / 2 + 1); ctx.globalAlpha = 1;
    }
    if (P.stamp && t >= P.stamp.t) {
      // It slams down: big and faint, to full size in a fifth of a second, a little crooked.
      const u = lwOut(lwSpan(t, P.stamp.t, 0.2)), txt = P.stamp.text.toUpperCase();
      ctx.save(); ctx.translate(PW / 2, PH * (P.lines.length ? 0.8 : 0.58)); ctx.rotate(-0.16); ctx.scale(1.8 - 0.8 * u, 1.8 - 0.8 * u); ctx.globalAlpha = u;
      const px = fit(ctx, txt, PW - pad * 4, txt.length <= 2 ? (P.lines.length ? 120 : 220) : 76, 900, face), w = ctx.measureText(txt).width + 50, h = px + 34;
      ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, 14); ctx.fillStyle = 'rgba(7,8,11,0.9)'; ctx.fill(); ctx.strokeStyle = ctx.fillStyle = P.stamp.color; ctx.lineWidth = 8; ctx.stroke();
      ctx.textAlign = 'center'; ctx.fillText(txt, 0, 3); ctx.restore();
    }
    it.tex.needsUpdate = true;
  };
  // Draw a prop with k (0–1) of each of its strokes laid down: a dash that grows from the start of every subpath.
  const draw = (it, k) => {
    const {ctx, pr} = it;
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    ctx.strokeStyle = ctx.fillStyle = '#ffffff'; ctx.lineCap = ctx.lineJoin = 'round';
    ctx.setLineDash(k >= 1 ? [] : [Math.max(0.01, 90 * k), 90]);
    if (pr.d) { ctx.translate(W * 0.1, 12); ctx.scale(W * 0.8 / 24, W * 0.8 / 24); ctx.lineWidth = 1.5; ctx.stroke(new Path2D(pr.d)); }
    else { ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `800 ${pr.text.length > 2 ? Math.round(300 / pr.text.length) : 200}px ${plan.display}`; ctx.lineWidth = 9; ctx.setLineDash(k >= 1 ? [] : [Math.max(0.01, 420 * k), 420]); ctx.strokeText(pr.text, W / 2, W * 0.56); }
    ctx.restore();
    if (pr.label) {
      ctx.globalAlpha = lwSpan(k, 0.5, 0.5); ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
      ctx.font = `700 34px ${plan.display}`; ctx.fillText(pr.label.toUpperCase(), W / 2, H - 14); ctx.globalAlpha = 1;
    }
    it.tex.needsUpdate = true;
  };
  return (t) => {
    for (const it of items) {
      const pr = it.pr, on = lwOut(lwSpan(t, pr.t, 0.6)), gone = pr.out === undefined ? 0 : lwInOut(lwSpan(t, pr.out, 0.35));
      it.sprite.visible = t >= pr.t && gone < 1;
      if (!it.sprite.visible) continue;
      if (pr.panel) {
        if (t < it.busy || it.drawn < it.busy) { drawPanel(it, t); it.drawn = t; }
        const h = pr.size * PH / PW, flare = Math.exp(-Math.max(0, t - pr.t - 0.45) / 0.3) * on;
        it.sprite.scale.set(pr.size, h, 1);
        // It rises out of the floor to stand a little above it.
        it.sprite.position.y = 0.06 - 0.3 * h * (1 - on);
        it.sprite.material.color.setScalar(1 + 0.35 * flare);
        it.sprite.material.opacity = 1 - gone;
        continue;
      }
      // Redraw only when the drawn share moves a step (24 steps over the draw-on).
      const k = Math.round(on * 24) / 24;
      if (k !== it.drawn) { draw(it, k); it.drawn = k; }
      const h = pr.size * H / W;
      it.sprite.scale.set(pr.size, h, 1);
      it.sprite.position.y = -0.3 * h * (1 - on);
      // A flare as the lines close, settling to a steady glow.
      const flare = Math.exp(-Math.max(0, t - pr.t - 0.45) / 0.3) * on;
      it.sprite.material.color.set(pr.color).multiplyScalar(1.9 + 1.4 * flare);
      it.sprite.material.opacity = 1 - gone;
    }
  };
}

/** Build the mascot. → update(t). */
function lwMascot(THREE, scene, plan) {
  const M = plan.mascot, cell = 8, c = lwCanvas(22 * cell, 17 * cell), ctx = c.getContext('2d'), tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({map: tex, transparent: true, alphaTest: 0.5, toneMapped: false}));
  sprite.center.set(0.5, 0);
  // Its colour spilling onto the road round it.
  const spill = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({map: lwRadialTexture(THREE, [[0, 'rgba(255,255,255,1)'], [0.35, 'rgba(255,255,255,0.45)'], [1, 'rgba(255,255,255,0)']]), color: new THREE.Color(M.color), transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false}));
  spill.rotation.x = -Math.PI / 2;
  scene.add(sprite, spill);
  const body = M.color, pal = {a: body, s: uiHostMix(body, '#000000', 0.32), h: uiHostMix(body, '#ffffff', 0.45), e: '#141414', g: '#ffffff', m: '#141414', k: uiHostMix('#ff6b6b', body, 0.35), o: '#050505'};
  let last = '';
  return (t) => {
    const shown = t >= M.t;
    sprite.visible = spill.visible = shown;
    if (!shown) return;
    // At a set it stands at the set's front left from just before the camera settles there; on the road it rides it.
    const keys = plan.camera, landed = (k) => k.t - 0.35 * k.travel;
    let home = null;
    for (const k of keys) if (t >= landed(k)) home = k;
    const s = lwPathS(plan, t), road = !home?.beside, moving = road && Math.abs(lwPathS(plan, t + 1 / 30) - s) > 0.004, at = road ? lwPathAt(plan.path, s) : {x: home.beside[0], z: home.beside[1]}, px = M.size / 17, life = t - M.t;
    const cue = M.poses.find(m => t >= m.t && t < m.until), woke = road && plan.path.stops.find(st => st.t !== null && t >= st.t && t < st.t + 1.3);
    const pose = cue ? cue.pose : moving ? 'hop' : woke ? 'cheer' : 'idle', since = cue ? t - cue.t : woke && !moving ? t - woke.t : life;
    let y = 0, tuck = false;
    // Hops are a smooth arc each (no squash); the idle bob moves in whole half-cells, as pixel art does.
    if (pose === 'hop' || pose === 'cheer') { const period = pose === 'hop' ? 0.36 : 0.5, air = Math.sin(Math.PI * ((since % period) / period)); y = air * (pose === 'hop' ? 2.4 : 1.6) * px; tuck = pose === 'hop' && air > 0.35; }
    else if (pose === 'surprised') y = Math.sin(Math.PI * lwSpan(since, 0, 0.32)) * 2.6 * px;
    else y = (Math.sin(life * Math.PI * 2 / 1.1) > 0.15 ? 1 : 0) * px * 0.5;
    // It drops in at its at, and again at each set.
    y += 2.2 * (1 - lwOut(lwSpan(t, Math.max(M.t, road ? M.t : landed(home)), 0.5)));
    // A blink every ~3 s, shifted per cycle so it never ticks like a metronome.
    const cycle = Math.floor((life + 0.9) / 3.1), inCycle = (life + 0.9) - cycle * 3.1, blinkAt = 0.4 + 2.2 * lwHash(cycle + 7, 3);
    const grid = uiHostGrid({pose, blink: !tuck && inCycle >= blinkAt && inCycle < blinkAt + 0.13, tuck, wave: Math.floor(since / 0.25) % 2}), key = grid.join('|');
    if (key !== last) {
      ctx.clearRect(0, 0, c.width, c.height);
      grid.forEach((row, gy) => { for (let gx = 0; gx < row.length; gx++) { const col = pal[row[gx]]; if (col) { ctx.fillStyle = col; ctx.fillRect(gx * cell, gy * cell, cell, cell); } } });
      tex.needsUpdate = true; last = key;
    }
    sprite.scale.set(M.size * 22 / 17, M.size, 1);
    sprite.position.set(at.x, 0.03 + y, at.z);
    spill.position.set(at.x, 0.02, at.z); spill.scale.setScalar(M.size * 3.2 * (1 - 0.25 * Math.min(1, y / M.size)));
  };
}

export {lwMascot, lwProps};
