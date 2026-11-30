// Theme-only pieces (docs/THEMES_RFC.md §2): the modules each theme folder
// adds, by theme. A style pack offers them through theme.pieces; with any
// other pack they are not offered (style.mjs moduleAllowedInTheme). The
// modules themselves join catalogue C (catalog-c.mjs), so both renderers
// draw them.

export const THEME_PIECES = Object.freeze({
  'comic-print': Object.freeze(['comic-panels', 'comic-burst', 'comic-caption'])
});

/** The theme a module belongs to, or null for a shared module. */
export const pieceTheme = (id) => Object.keys(THEME_PIECES).find((theme) => THEME_PIECES[theme].includes(id)) ?? null;
