// h("div", {class: "x", onclick}, ...children): an element. Text children are text nodes, so nothing a note or a catalogue says is read as markup.
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === false || value === null || value === undefined) continue;
    if (key.startsWith("on")) el.addEventListener(key.slice(2), value);
    else if (key === "style" && typeof value === "object") Object.assign(el.style, value);
    else if (key in el && key !== "list") el[key] = value;
    else el.setAttribute(key, value === true ? "" : value);
  }
  for (const child of children.flat()) if (child !== null && child !== undefined && child !== false) el.append(child);
  return el;
}

export function icon(name) {
  const paths = {
    play: '<path d="M4 2.5v11l9-5.5z" fill="currentColor"/>',
    stop: '<rect x="3.5" y="3.5" width="9" height="9" rx="1.5" fill="currentColor"/>',
    none: '<path d="M2 2l12 12M3.5 5.5v6h9v-1M6 3.5h6.5V9" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>',
    monitor: '<rect x="1.8" y="2.5" width="12.4" height="8.5" rx="1.4" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M5.5 13.8h5M8 11v2.8" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>',
    mic: '<rect x="5.8" y="1.8" width="4.4" height="7.6" rx="2.2" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M3.6 7.6a4.4 4.4 0 0 0 8.8 0M8 12v2.3" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>',
    check: '<path d="M3 8.5l3.2 3.2L13 4.8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    grid: '<path d="M2.5 2.5h4.5v4.5H2.5zM9 2.5h4.5v4.5H9zM2.5 9h4.5v4.5H2.5zM9 9h4.5v4.5H9z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/>',
    list: '<path d="M2.5 4h11M2.5 8h11M2.5 12h11" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>',
    phone: '<rect x="4.5" y="1.5" width="7" height="13" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M7 12.3h2" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>',
    trash: '<path d="M2.5 4.5h11M6 4.5V3h4v1.5M4 4.5l.7 9h6.6l.7-9M6.8 7v4.5M9.2 7v4.5" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>',
    wide: '<rect x="1.5" y="4" width="13" height="8" rx="1.3" fill="none" stroke="currentColor" stroke-width="1.3"/>',
    tall: '<rect x="4" y="1.5" width="8" height="13" rx="1.3" fill="none" stroke="currentColor" stroke-width="1.3"/>',
    square: '<rect x="3" y="3" width="10" height="10" rx="1.3" fill="none" stroke="currentColor" stroke-width="1.3"/>',
    person: '<circle cx="8" cy="5.2" r="2.7" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M2.8 14c.5-2.8 2.6-4.4 5.2-4.4s4.7 1.6 5.2 4.4" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>',
    camera: '<path d="M2 5h2.6l1-1.5h4.8l1 1.5H14v7.5H2z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/><circle cx="8" cy="8.6" r="2.3" fill="none" stroke="currentColor" stroke-width="1.3"/>'
  };
  const span = document.createElement("span");
  span.style.display = "contents";
  span.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true">${paths[name]}</svg>`;
  return span.firstChild;
}

export const clock = (seconds) => `${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(1).padStart(4, "0")}`;
