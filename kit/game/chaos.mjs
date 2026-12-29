// The end of the world, for the back of a shot: bangs, smoke, beams and things
// that fly past, in a three.js scene. Made to be seen big and out of focus
// behind two people who take no notice.
//
//   const chaos = makeChaos(THREE, scene);
//   chaos.bang([0, 20, -60], 6);          // a fireball 6 across, now
//   chaos.beam([-20, 30, -80], [25, 24, -80], { colour: "#ff5a4a" });
//   chaos.war({ middle: [0, 24, -70], wide: 30, tall: 14, every: 0.25 });
//   chaos.step(1 / 60);                   // move it all on; call once in every act()
//
// Chances come from Math.random, which the film clock deals from the shot's
// seed, so the same shot goes off the same way every time it is filmed.

const chance = (low, high) => low + Math.random() * (high - low);

export function makeChaos(THREE, scene, { most = 900, fire = ["#fff0b8", "#ff9a2a", "#e8431e"], smoke = ["#4a3a56", "#342a44"] } = {}) {
  const at = new THREE.Object3D();
  const tint = new THREE.Color();
  const flame = fire.map((value) => new THREE.Color(value).multiplyScalar(1.9)); // brighter than white, so it glows
  const dark = smoke.map((value) => new THREE.Color(value));
  // A lump, not a ball: each point is pushed in or out a little.
  const lump = new THREE.IcosahedronGeometry(1, 3);
  const point = lump.attributes.position;
  for (let i = 0; i < point.count; i += 1) { const [x, y, z] = [point.getX(i), point.getY(i), point.getZ(i)]; const k = 1 + 0.13 * Math.sin(x * 7 + 1) * Math.sin(y * 6) + 0.08 * Math.sin(z * 9); point.setXYZ(i, x * k, y * k, z * k); }
  const cloud = new THREE.InstancedMesh(lump, new THREE.MeshBasicMaterial({ fog: false }), most);
  cloud.frustumCulled = false;
  cloud.count = 0;
  cloud.setColorAt(0, tint.set("#ffffff"));
  scene.add(cloud);
  const puffs = [];
  const beams = [];
  const wars = [];
  const later = [];
  let now = 0;

  const puff = ({ from, push = [0, 0, 0], size = 1, lasts = 1, rise = 0, drag = 2.5, burns = true, colour = null }) => {
    if (puffs.length >= most) puffs.shift();
    puffs.push({ p: [...from], v: [...push], size, lasts, rise, drag, burns, age: 0, turn: chance(0, 6), hot: Math.random() < 0.6 ? 1 : 2, cold: colour ? new THREE.Color(colour) : dark[Math.random() * dark.length | 0] });
  };
  const chaos = {
    puff,
    /** A fireball `size` across: a white heart, fire that rolls up and goes dark, and a second pop inside the big ones. */
    bang(from, size = 3) {
      puff({ from, size: size * 0.55, lasts: 0.14 });
      const count = 9 + Math.min(18, Math.round(size * 2));
      for (let i = 0; i < count; i += 1) {
        const around = (i / count) * 6.283 + chance(-0.4, 0.4);
        const up = chance(-0.25, 1.05);
        const fast = size * chance(0.9, 2.1);
        puff({ from: [from[0] + Math.cos(around) * size * 0.1, from[1] + up * size * 0.1, from[2] + Math.sin(around) * size * 0.1], push: [Math.cos(around) * fast, up * fast, Math.sin(around) * fast], size: size * chance(0.16, 0.3), lasts: chance(0.55, 1.05) * (0.8 + size * 0.05), rise: 1.5 + size * 0.5, drag: 4 });
      }
      if (size > 4) later.push({ t: now + 0.1, run: () => { for (let i = 0; i < 7; i += 1) puff({ from: from.map((value) => value + chance(-0.4, 0.4) * size), push: [chance(-1, 1) * size, chance(0, 1) * size, 0], size: size * chance(0.12, 0.22), lasts: chance(0.4, 0.8), rise: 3, drag: 4 }); } });
    },
    /** One puff of smoke, dust or steam. */
    smoke(from, size = 1, colour = null) { puff({ from, push: [chance(-0.5, 0.5) * size, chance(1, 2.5) * size, 0], size: size * chance(0.7, 1.3), lasts: chance(1, 2), rise: size, drag: 0.8, burns: false, colour }); },
    /** A bolt of light from one place to another, with a small bang where it lands. */
    beam(from, to, { colour = "#ff5a4a", thick = 0.2, fast = 160, lands = 1.5 } = {}) {
      const a = new THREE.Vector3(...from);
      const b = new THREE.Vector3(...to);
      const bolt = new THREE.Mesh(new THREE.CapsuleGeometry(thick, thick * 22, 3, 6), new THREE.MeshBasicMaterial({ fog: false, color: tint.set(colour).clone().multiplyScalar(2.6) }));
      bolt.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
      bolt.position.copy(a);
      scene.add(bolt);
      beams.push({ bolt, a, b, age: 0, lasts: a.distanceTo(b) / fast, lands });
    },
    /** Bangs all over a stretch of sky, one about every `every` seconds, until it is stopped. → stop() */
    war({ middle, wide = 30, tall = 12, deep = 12, every = 0.25, size = [2, 5], beams: bolts = true, warm = 1.5 }) {
      const war = { next: 0, stopped: false, spot: () => [middle[0] + chance(-wide, wide), middle[1] + chance(-tall, tall), middle[2] + chance(-deep, deep)], every, size, bolts };
      wars.push(war);
      // Already going when the shot opens.
      for (let t = 0; t < warm; t += 1 / 30) chaos.step(1 / 30);
      return () => { war.stopped = true; };
    },
    /** Send something along a path: path(t) → [x, y, z]. It faces where it is going (+z forward) and leans into the turn. */
    fly(thing, path, t) {
      const [here, next, after] = [t, t + 0.05, t + 0.3].map((when) => new THREE.Vector3(...path(when)));
      thing.position.copy(here);
      const bend = after.sub(next).sub(next.clone().sub(here));
      thing.up.set(bend.x * -0.06, 1, bend.z * -0.06).normalize();
      thing.lookAt(next);
    },
    step(seconds) {
      now += seconds;
      for (const war of wars) {
        war.next -= seconds;
        if (war.stopped || war.next > 0) continue;
        war.next = war.every * chance(0.6, 1.4);
        chaos.bang(war.spot(), chance(...war.size));
        if (war.bolts) chaos.beam(war.spot(), war.spot(), { colour: Math.random() < 0.5 ? "#ff5a4a" : "#5ad8ff", lands: 0 });
      }
      for (let i = later.length - 1; i >= 0; i -= 1) if (later[i].t <= now) later.splice(i, 1)[0].run();
      for (let i = beams.length - 1; i >= 0; i -= 1) {
        const beam = beams[i];
        beam.age += seconds;
        beam.bolt.position.lerpVectors(beam.a, beam.b, Math.min(1, beam.age / beam.lasts));
        if (beam.age < beam.lasts) continue;
        scene.remove(beam.bolt);
        beam.bolt.geometry.dispose();
        beam.bolt.material.dispose();
        beams.splice(i, 1);
        if (beam.lands) chaos.bang(beam.b.toArray(), beam.lands);
      }
      let shown = 0;
      for (let i = puffs.length - 1; i >= 0; i -= 1) {
        const p = puffs[i];
        p.age += seconds;
        const k = p.age / p.lasts;
        if (k >= 1) { puffs.splice(i, 1); continue; }
        const slow = Math.exp(-p.drag * seconds);
        p.v = [p.v[0] * slow, p.v[1] * slow + p.rise * seconds, p.v[2] * slow];
        for (let axis = 0; axis < 3; axis += 1) p.p[axis] += p.v[axis] * seconds;
        at.position.set(...p.p);
        at.rotation.set(p.turn, p.turn * 2 + k * 2, 0);
        at.scale.setScalar(Math.max(0.001, p.size * (k < 0.25 ? 0.5 + k * 3 : 1.25 * (1 - (k - 0.25) / 0.75))));
        at.updateMatrix();
        cloud.setMatrixAt(shown, at.matrix);
        if (!p.burns) tint.copy(p.cold);
        else if (k < 0.3) tint.copy(flame[0]).lerp(flame[p.hot], k / 0.3);
        else tint.copy(flame[p.hot]).lerp(p.cold, Math.min(1, (k - 0.3) / 0.35));
        cloud.setColorAt(shown, tint);
        shown += 1;
      }
      cloud.count = shown;
      cloud.instanceMatrix.needsUpdate = true;
      cloud.instanceColor.needsUpdate = true;
    }
  };
  return chaos;
}
