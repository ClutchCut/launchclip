// What the gallery remembers between visits (the grid's aspect, the style or
// colours and the background the previews are drawn with, the open section),
// and how a preview is asked for with them. No DOM here: the page passes
// localStorage in, and the tests pass a stand-in.
export const PREFS_KEY = "launchclip.studio.gallery";
export const COLOR_ROLES = ["bg", "primary", "accent", "ink", "paper"];
export const DEFAULT_PREFS = Object.freeze({ aspect: "p", style: "", colors: null, background: "", drawing: "", tab: "" });
const HEX = /^#[0-9a-f]{6}$/i;

/** Stored prefs made safe: anything unknown falls back to its default. lists: {styles, backgrounds, drawings, tabs} (ids). */
export function cleanPrefs(value, lists = {}) {
  const given = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  const known = (list, id) => typeof id === "string" && (list ?? []).includes(id);
  const colors = given.colors && typeof given.colors === "object" && COLOR_ROLES.every((role) => HEX.test(given.colors[role] ?? "")) ? Object.fromEntries(COLOR_ROLES.map((role) => [role, given.colors[role].toLowerCase()])) : null;
  return {
    aspect: given.aspect === "l" ? "l" : "p",
    // Colours of your own replace a style's; one or the other.
    style: !colors && known(lists.styles, given.style) ? given.style : "",
    colors,
    background: known(lists.backgrounds, given.background) ? given.background : "",
    drawing: known(lists.drawings, given.drawing) ? given.drawing : "",
    tab: known(lists.tabs, given.tab) ? given.tab : ""
  };
}

export function loadPrefs(storage, lists) {
  let stored = null;
  try { stored = JSON.parse(storage?.getItem(PREFS_KEY) ?? "null"); } catch { stored = null; }
  return cleanPrefs(stored, lists);
}

/** Saves and returns the cleaned prefs. A browser that refuses storage (private mode) just does not remember. */
export function savePrefs(storage, prefs, lists) {
  const clean = cleanPrefs(prefs, lists);
  try { storage?.setItem(PREFS_KEY, JSON.stringify(clean)); } catch { /* not remembered */ }
  return clean;
}

/** The aspect a sample is drawn in: its own when it has only one, else the grid's. */
export const sampleAspect = (sample, prefs) => (sample.fixed && sample.native ? sample.native : prefs.aspect);

/** The address of a frame sample drawn the way the prefs ask. extra: the player's own query ("bare&muted&t=2"). */
export function sampleUrl(sample, prefs, extra = "") {
  const query = [`a=${sampleAspect(sample, prefs)}`];
  if (sample.tune) {
    if (prefs.colors) query.push(`c=${COLOR_ROLES.map((role) => prefs.colors[role].slice(1)).join(",")}`);
    else if (prefs.style) query.push(`style=${encodeURIComponent(prefs.style)}`);
    if (prefs.background && !sample.noBackground) query.push(`bg=${encodeURIComponent(prefs.background)}`);
  }
  if (prefs.drawing && sample.url.startsWith("/sample/character/")) query.push(`drawing=${encodeURIComponent(prefs.drawing)}`);
  return `${sample.url}?${query.join("&")}${extra ? `&${extra}` : ""}`;
}
