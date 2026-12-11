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
  const W = 256, H = 320;
  const items = plan.props.map((pr) => {
    const c = lwCanvas(W, H), tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({map: tex, color: new THREE.Color(pr.color), transparent: true, depthWrite: false, toneMapped: false}));
    // Stood on its bottom edge, so it rises out of the floor (which hides what is still below it).
    sprite.center.set(0.5, 0);
    sprite.position.set(pr.pos[0], 0, pr.pos[2]);
    scene.add(sprite);
    return {pr, sprite, ctx: c.getContext('2d'), tex, drawn: -1};
  });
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
    const s = lwPathS(plan, t), moving = Math.abs(lwPathS(plan, t + 1 / 30) - s) > 0.004, at = lwPathAt(plan.path, s), px = M.size / 17, life = t - M.t;
    const cue = M.poses.find(m => t >= m.t && t < m.until), woke = plan.path.stops.find(st => st.t !== null && t >= st.t && t < st.t + 1.3);
    const pose = cue ? cue.pose : moving ? 'hop' : woke ? 'cheer' : 'idle', since = cue ? t - cue.t : woke && !moving ? t - woke.t : life;
    let y = 0, tuck = false;
    // Hops are a smooth arc each (no squash); the idle bob moves in whole half-cells, as pixel art does.
    if (pose === 'hop' || pose === 'cheer') { const period = pose === 'hop' ? 0.36 : 0.5, air = Math.sin(Math.PI * ((since % period) / period)); y = air * (pose === 'hop' ? 2.4 : 1.6) * px; tuck = pose === 'hop' && air > 0.35; }
    else if (pose === 'surprised') y = Math.sin(Math.PI * lwSpan(since, 0, 0.32)) * 2.6 * px;
    else y = (Math.sin(life * Math.PI * 2 / 1.1) > 0.15 ? 1 : 0) * px * 0.5;
    // It drops in at its at.
    y += 2.2 * (1 - lwOut(lwSpan(t, M.t, 0.5)));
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
