// What every place that takes a scene out of a storyboard does next (the planner, the duration fit, finish's
// layout repair): a plan that was a valid story with the scene must be one without it.

/**
 * After tooling takes scenes out of a storyboard, nothing in it may still
 * lean on them: the story was valid with them, and must be without. The
 * moments name only scenes that are left; the scene that is now first has no
 * cut into it; the one that is now last has none to ring past; and a cut that
 * two scenes now share is a J or an L, not both. Changes the storyboard.
 * → what was taken off, as warnings
 */
export function tidyAfterDrop(storyboard) {
  const scenes = Array.isArray(storyboard?.scenes) ? storyboard.scenes.filter((scene) => scene && typeof scene === "object") : [];
  const notes = [];
  const ids = new Set(scenes.map((scene) => scene.id));
  const direction = storyboard?.direction;
  if (Array.isArray(direction?.moments)) {
    const kept = direction.moments.filter((id) => ids.has(id));
    if (kept.length !== direction.moments.length) {
      notes.push(`direction: tooling took ${direction.moments.filter((id) => !ids.has(id)).join(", ")} off direction.moments (no longer in the storyboard)`);
      if (kept.length) direction.moments = kept; else delete direction.moments;
    }
  }
  const off = (scene, field, why) => {
    if (scene?.sound?.[field] === undefined) return;
    delete scene.sound[field];
    if (!Object.keys(scene.sound).length) delete scene.sound;
    notes.push(`sound: tooling took ${field} off ${scene.id} (${why})`);
  };
  // First, last and the scene before are counted as the story validation counts them: among the track-0 scenes, in order.
  const cutting = scenes.filter((scene) => (scene.track ?? 0) === 0);
  for (const scene of scenes) {
    const place = cutting.indexOf(scene), before = place > 0 ? cutting[place - 1] : null;
    if (place === 0) { off(scene, "prelap", "it is now the first scene"); off(scene, "into", "it is now the first scene"); }
    if (place === cutting.length - 1) off(scene, "tail", "it is now the last scene");
    if (before?.sound?.tail !== undefined) {
      off(scene, "prelap", `${before.id} now rings over the same cut`);
      if (scene.sound?.into === "silence") off(scene, "into", `${before.id} now rings over the same cut`);
    }
  }
  return notes;
}
