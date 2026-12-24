// Where each plate shows text, so a patterned background keeps quiet there
// (kit/core/backgrounds.mjs calmBackground). Both compilers and the layout
// gate ask here, so they agree on the area.
//
// A plate's area is one box: its own scene's declared rect and those of the
// overlay scenes on screen with it. A scene that declares no geometry (a
// custom module) counts as the whole safe zone. Pictures and decor carry no
// text to protect.
//
// Pure ESM that imports only kit/core siblings.

import { PATTERN_TEXT_LIMIT, backgroundPlan, calmAlphaAt, calmBackground, cutoutBackground, patternStrength, sceneBackground } from './backgrounds.mjs';
import { resolveCamera } from './camera-world.mjs';
import { layoutExtras, profileGeometry } from './layout-check.mjs';
import { resolveModule } from './modules.mjs';
import { scenePlatePlan, storyPlatePlan } from './plates.mjs';
import { sceneWindows } from './transitions.mjs';

const TEXT = new Set(['text', 'hero']);
const solid = (rect) => (rect?.width > 0 && rect?.height > 0 ? { x: rect.x, y: rect.y, width: rect.width, height: rect.height } : null);
const canvasOf = (story) => ({ width: Number(story?.format?.width), height: Number(story?.format?.height) });

const within = (rect, box) => rect.x >= box.x - 1 && rect.y >= box.y - 1 && rect.x + rect.width <= box.x + box.width + 1 && rect.y + rect.height <= box.y + box.height + 1;

function union(a, b) {
  if (!a || !b) return a ?? b ?? null;
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return { x, y, width: Math.max(a.x + a.width, b.x + b.width) - x, height: Math.max(a.y + a.height, b.y + b.height) - y };
}

/** The box a scene's text can sit in (canvas px), or null for a scene with none. end: when its render window ends. */
export function sceneTextArea(story, scene, end) {
  let layout = null;
  try { layout = resolveModule(scene, story, { end }).layout; } catch { /* a custom module declares none */ }
  const canvas = canvasOf(story);
  const main = solid(layout?.rect) ?? solid(scene.params?.rect) ?? profileGeometry(canvas).safeZone;
  // Text a module draws beside its main rect (a chart's label, a picture's facts).
  const parts = layout ? layoutExtras(layout, { id: scene.id, start: Number(scene.start), end: Number(scene.end), canvas }).parts : [];
  const text = parts.filter((part) => TEXT.has(part.role) && solid(part.rect)).map((part) => solid(part.rect));
  const own = TEXT.has(layout?.role ?? scene.params?.role ?? 'text');
  return [...(own ? [main] : []), ...text.filter((rect) => own || !within(rect, main))].reduce(union, null);
}

/**
 * The story background with its marks quiet behind text.
 * → {world, scene(id)}: world is the one fixed background of a world camera or
 * a cutout presenter (every scene's text), scene(id) the background a plate
 * draws. `plan` itself, untouched, when it draws no marks to quieten.
 */
export function calmBackdrops(story, plan = backgroundPlan(story)) {
  if (!(patternStrength(plan) > PATTERN_TEXT_LIMIT)) return { world: plan, scene: () => plan };
  const areas = sceneWindows(story).scenes.map((entry) => ({ entry, area: sceneTextArea(story, entry.scene, entry.renderEnd) }));
  const calm = (list) => calmBackground(plan, list.reduce((box, { area }) => union(box, area), null), canvasOf(story));
  const beside = (own) => areas.filter((other) => other === own || (!other.entry.plate && other.entry.start < own.entry.renderEnd && other.entry.renderEnd > own.entry.start));
  const plates = new Map(areas.filter(({ entry }) => entry.plate).map((own) => [own.entry.scene.id, calm(beside(own))]));
  return { world: calm(areas), scene: (id) => plates.get(id) ?? plan };
}

// A held drift moves text a few pixels past its declared rect, onto the soft edge.
const DRIFT_ALLOWANCE = 1.5;

/**
 * The layout gate's pattern-behind-text rule: text over background marks that
 * stand off the ground far enough to break up small type. The contrast rule
 * cannot see this: every colour under the text can pass its ratio while the
 * dots between the letters make it hard to read.
 * A scene's elements are read on its own plate, an overlay's on every plate it
 * is on screen with; text over a picture is the picture's concern.
 * elements: the layout check's, [{id, role, rect, start, end}]
 * drops: what the plates draw (calmBackdrops)
 */
export function patternTextFindings(story, elements, drops = calmBackdrops(story)) {
  const fixed = resolveCamera(story).mode === 'world' || cutoutBackground(story);
  const limit = PATTERN_TEXT_LIMIT * DRIFT_ALLOWANCE;
  const findings = [];
  const seen = new Set();
  const windows = sceneWindows(story).scenes;
  // The scene an element belongs to: a part's id is its scene's plus a suffix.
  const ownerOf = (id) => windows.filter(({ scene }) => id === scene.id || id.startsWith(`${scene.id}-`)).sort((a, b) => b.scene.id.length - a.scene.id.length)[0];
  const pictures = elements.filter((element) => element.role === 'media' && solid(element.rect));
  const overPicture = ({ rect, start, end }) => pictures.some((picture) => picture.start < end && picture.end > start && within(rect, picture.rect));
  for (const entry of windows) {
    if (!entry.plate || !(sceneBackground(story, entry.scene) || fixed)) continue;
    // A backdrop plate replaces the background on the scenes it covers.
    if (scenePlatePlan(story, entry.scene) || storyPlatePlan(story)) continue;
    const plan = fixed ? drops.world : drops.scene(entry.scene.id);
    if (patternStrength(plan) <= limit) continue;
    for (const element of elements) {
      if (seen.has(element.id) || !(element.role === 'text' || element.role === 'hero') || !solid(element.rect)) continue;
      const owner = ownerOf(String(element.id));
      if (owner?.plate ? owner !== entry : !(Number(element.start) < entry.renderEnd && Number(element.end) > entry.start)) continue;
      if (overPicture(element)) continue;
      const { x, y, width, height } = element.rect;
      const alpha = Math.max(...[0, 0.25, 0.5, 0.75, 1].flatMap((i) => [0, 0.25, 0.5, 0.75, 1].map((j) => calmAlphaAt(plan, x + width * i, y + height * j))));
      const strength = patternStrength(plan, alpha);
      if (strength <= limit) continue;
      seen.add(element.id);
      findings.push({ rule: 'pattern-behind-text', severity: 'error', ids: [element.id], at: Number(element.start),
        detail: `the ${plan.kind} background's marks stand ${Math.round(strength)} L* off the ground behind ${element.id}'s text; over ${limit} they break up small type. Lower background.params.intensity or opacity, or keep the text inside the module's rect` });
    }
  }
  return findings;
}
