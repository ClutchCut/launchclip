// How a grade or finish pass is shown on one still: the contact sheet
// (scripts/finish-sheet.mjs) and the studio gallery's Grades and finish tab
// both read these, so a preview never drifts from the sheet.

// Each sheet tile: a label and the story.finish it shows.
export const SHEET = Object.freeze([
  { label: "none", finish: [] },
  { label: "grade teal-amber", finish: [{ pass: "grade", preset: "teal-amber" }] },
  { label: "grade warm-film, brand tint", finish: [{ pass: "grade", preset: "warm-film", tint: "brand" }] },
  { label: "grain 0.12", finish: [{ pass: "grain", amount: 0.12 }] },
  { label: "aberration 3 px", finish: [{ pass: "aberration", px: 3 }] },
  { label: "aberration + grade + grain", finish: [{ pass: "aberration", px: 2 }, { pass: "grade", preset: "cool-tech" }, { pass: "grain", amount: 0.08 }] },
  { label: "bloom 0.65 / 1.2", finish: [{ pass: "bloom", threshold: 0.65, strength: 1.2 }] },
  { label: "zoom-blur 0.18 (on a hit)", finish: [{ pass: "zoom-blur", amount: 0.18, at: "here" }] },
  { label: "burn (mid-hit)", finish: [{ pass: "burn", at: "here", frames: 14 }], offset: -3 },
  { label: "crt", finish: [{ pass: "crt", scan: 0.5, grille: 0.3, curvature: 0.06, tracking: 0.5 }] },
  { label: "halftone dot", finish: [{ pass: "halftone", cell: 12 }] },
  { label: "halftone line", finish: [{ pass: "halftone", cell: 10, mode: "line", angle: 30 }] },
  { label: "halftone duotone", finish: [{ pass: "halftone", cell: 10, mode: "duotone" }] },
  { label: "scratches 0.8", finish: [{ pass: "scratches", amount: 0.8, density: 0.8 }] },
  { label: "dust 0.8", finish: [{ pass: "dust", amount: 0.8, density: 0.6 }] },
  { label: "photocopy", finish: [{ pass: "photocopy" }] },
  { label: "light-leak 0.7", finish: [{ pass: "light-leak", amount: 0.7 }] },
  { label: "archive: film + scratches + dust", finish: [{ pass: "grade", preset: "warm-film", strength: 0.35 }, { pass: "scratches" }, { pass: "dust" }, { pass: "grain", amount: 0.05 }] },
  { label: "crt + bloom + grain", finish: [{ pass: "crt", scan: 0.45, grille: 0.25 }, { pass: "bloom", threshold: 0.7, strength: 0.8 }, { pass: "grain", amount: 0.06 }] }
]);

/**
 * The finish list one gallery tile shows: kind "grade" (a grade preset) or
 * "finish" (a pass, with the sheet's settings for it when it has a tile of
 * its own). → {finish, offset}. A grade alone runs through the chain with a
 * zero grain, as the sheet does.
 */
export function previewFinish(kind, name) {
  if (kind === "grade") return { finish: [{ pass: "grade", preset: name }, { pass: "grain", amount: 0 }], offset: 0 };
  const tile = SHEET.find((entry) => entry.finish.length === 1 && entry.finish[0].pass === name);
  return { finish: tile ? tile.finish : [{ pass: name }], offset: tile?.offset ?? 0 };
}
