// A film camera for a three.js game: what is far from the subject goes soft,
// bright things glow, and the colours are graded. The game keeps drawing the
// way it always does; while the cinema is on, its picture goes through here
// on the way to the screen.
//
//   const cinema = makeCinema(THREE, { renderer, scene, camera });
//   cinema.on();
//   cinema.focus = [x, y, z];   // stays sharp; move it to pull focus
//   cinema.blur = 1;            // 0 all sharp, 1 a portrait lens, 2 very soft
//
// Works with any WebGLRenderer from three.js r150 on. It needs the game to
// draw with renderer.render(scene, camera); a game with its own
// post-processing keeps that instead.

const FULL_SCREEN = "varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";
// How far out of focus a depth is, as a share of the picture's height. Nearer than the subject is below zero.
const LENS = `
  uniform sampler2D picture; uniform sampler2D depths; uniform float nearest; uniform float farthest;
  uniform float subject; uniform float strength; uniform vec2 shape; varying vec2 at;
  const float MOST = 0.014;
  float distanceAt(vec2 p) { float d = texture2D(depths, p).x * 2.0 - 1.0; return 2.0 * nearest * farthest / (farthest + nearest - d * (farthest - nearest)); }
  float softness(float away) { return clamp(strength * (away - subject) / (away * subject), -MOST, MOST); }
`;
const SPIRAL = "vec2 spiral(int i, float count) { float turn = float(i) * 2.399963; return vec2(cos(turn), sin(turn)) * sqrt((float(i) + 0.5) / count); }";
const SOFT = `${LENS}${SPIRAL}
  void main() {
    float here = distanceAt(at);
    float mine = abs(softness(here));
    // Something soft in front of us spills over the edge of what is behind it.
    float spill = 0.0;
    for (int i = 0; i < 12; i++) spill = max(spill, -softness(distanceAt(at + spiral(i, 12.0) * MOST * 0.8 * shape)));
    float reach = max(mine, spill * 0.9);
    vec3 sum = vec3(0.0); float weight = 0.0001;
    for (int i = 0; i < 52; i++) {
      vec2 step = spiral(i, 52.0) * reach;
      vec2 p = at + step * shape;
      float away = distanceAt(p);
      float theirs = abs(softness(away));
      float counts = smoothstep(length(step) - 0.0014, length(step) + 0.0006, theirs);
      if (away < here - 0.4 && theirs < 0.0012) counts = 0.0; // a sharp thing in front keeps its edge
      vec3 light = min(texture2D(picture, p).rgb, vec3(5.0));
      counts *= 1.0 + dot(light, vec3(0.33));                  // bright spots open into discs
      sum += light * counts; weight += counts;
    }
    gl_FragColor = vec4(sum / weight, clamp(reach / 0.0022, 0.0, 1.0));
  }`;
const GLOW = `${LENS}${SPIRAL}
  void main() {
    vec3 sum = vec3(0.0);
    for (int i = 0; i < 40; i++) { vec2 step = spiral(i, 40.0); sum += max(min(texture2D(picture, at + step * 0.045 * shape).rgb, vec3(4.0)) - 1.05, 0.0) * (1.0 - length(step) * 0.7); }
    gl_FragColor = vec4(sum / 22.0, 1.0);
  }`;
const FINAL = `${LENS}
  uniform sampler2D soft; uniform sampler2D glowing; uniform vec3 glowTint; uniform vec3 shade; uniform vec3 light; uniform float vignette; uniform float colour; uniform float grainAt;
  void main() {
    vec4 blurred = texture2D(soft, at);
    vec3 c = mix(texture2D(picture, at).rgb, blurred.rgb, smoothstep(0.25, 0.95, blurred.a));
    c += texture2D(glowing, at).rgb * glowTint;
    float level = dot(c, vec3(0.3, 0.55, 0.15));
    c = mix(vec3(level), c, colour) * mix(shade, light, smoothstep(0.05, 0.75, level));
    c *= 1.0 - vignette * smoothstep(0.28, 0.78, length((at - vec2(0.5, 0.52)) * vec2(0.95, 1.0)));
    gl_FragColor = vec4(c, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    gl_FragColor.rgb += (fract(sin(dot(gl_FragCoord.xy + grainAt, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.012;
  }`;

/** grade: {shade, light, glow} as colours, {vignette, colour} as numbers. */
export function makeCinema(THREE, { renderer, scene, camera, grade = {} }) {
  const plain = renderer.render.bind(renderer);
  const colour = (value) => new THREE.Color(value);
  const lens = () => ({ picture: { value: null }, depths: { value: null }, nearest: { value: 0.1 }, farthest: { value: 100 }, subject: { value: 5 }, strength: { value: 0 }, shape: { value: new THREE.Vector2(1, 1) } });
  const pass = (fragmentShader, more = {}) => new THREE.ShaderMaterial({ uniforms: { ...lens(), ...more }, vertexShader: FULL_SCREEN, fragmentShader, depthTest: false, depthWrite: false });
  const soft = pass(SOFT);
  const glow = pass(GLOW);
  const final = pass(FINAL, {
    soft: { value: null }, glowing: { value: null }, grainAt: { value: 0 },
    glowTint: { value: colour(grade.glow ?? "#ffd9a8").multiplyScalar(0.55) },
    // Shadows lean one way and lights the other: that is most of what "graded" means.
    shade: { value: colour(grade.shade ?? "#f4f2ff") }, light: { value: colour(grade.light ?? "#fffaf0") },
    vignette: { value: grade.vignette ?? 0.4 }, colour: { value: grade.colour ?? 1.06 }
  });
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), soft);
  sheet.frustumCulled = false;
  const stage = new THREE.Scene();
  stage.add(sheet);
  const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const size = new THREE.Vector2();
  const forward = new THREE.Vector3();
  let targets = null;
  let drawing = false;
  let picture = 0;

  const fit = () => {
    renderer.getDrawingBufferSize(size);
    if (targets?.width === size.x && targets?.height === size.y) return;
    for (const old of targets ? [targets.sharp, targets.soft, targets.glow] : []) old.dispose();
    const target = (share, more = {}) => new THREE.WebGLRenderTarget(Math.max(1, Math.round(size.x * share)), Math.max(1, Math.round(size.y * share)), { type: THREE.HalfFloatType, ...more });
    const sharp = target(1, { samples: 4 });
    sharp.depthTexture = new THREE.DepthTexture(sharp.width, sharp.height, THREE.UnsignedIntType);
    targets = { width: size.x, height: size.y, sharp, soft: target(0.5), glow: target(0.25) };
  };

  const cinema = {
    focus: null,
    blur: 1,
    draw() {
      fit();
      camera.updateMatrixWorld();
      camera.getWorldDirection(forward);
      const away = cinema.focus ? Math.max(0.3, new THREE.Vector3(...cinema.focus).sub(camera.position).dot(forward)) : 0;
      renderer.setRenderTarget(targets.sharp);
      renderer.clear();
      plain(scene, camera);
      const run = (material, into) => {
        const u = material.uniforms;
        u.picture.value = targets.sharp.texture;
        u.depths.value = targets.sharp.depthTexture;
        u.nearest.value = camera.near;
        u.farthest.value = camera.far;
        u.subject.value = away || 1;
        u.strength.value = away ? 0.05 * cinema.blur : 0;
        u.shape.value.set(size.y / size.x, 1);
        sheet.material = material;
        renderer.setRenderTarget(into);
        plain(stage, flat);
      };
      run(soft, targets.soft);
      run(glow, targets.glow);
      final.uniforms.soft.value = targets.soft.texture;
      final.uniforms.glowing.value = targets.glow.texture;
      final.uniforms.grainAt.value = picture;
      picture = (picture + 1) % 97;
      run(final, null);
    },
    on() {
      renderer.render = (what, through) => {
        if (drawing || what !== scene || through !== camera || renderer.getRenderTarget()) { plain(what, through); return; }
        drawing = true;
        try { cinema.draw(); } finally { drawing = false; }
      };
      return cinema;
    },
    off() { renderer.render = plain; return cinema; }
  };
  return cinema;
}
