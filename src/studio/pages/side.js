// The studio's one navigation, on every page: New video, the person's videos with where each stands,
// and the Library and Film on phone. On a phone it folds into a drawer behind a menu button.
import { h, icon } from "/static/dom.js";
import { pasteAsk } from "/static/shoot-agent.js";
import { phoneCode } from "/static/shoot-home.js";
import { currentKey, sideRows } from "/static/side-rows.js";

const ASK = "Plan a shoot block of short videos about <your theme>";
const json = (url) => fetch(url).then((response) => (response.ok ? response.json() : null), () => null);
let side = null, rows = [], phone = null;

function paint() {
  const now = currentKey(location);
  const on = (row) => row.key === now || row.also === now;
  // Videos by their title and stage; a block's name only tells apart two videos of the same title.
  const list = ["In progress", "Done"].map((group) => {
    const mine = rows.filter((row) => row.group === group);
    return mine.length ? h("section", {}, h("h2", {}, group), mine.map((row) => h("a", { href: row.href, "aria-current": on(row) ? "page" : null },
      h("span", {}, row.title), h("em", { class: row.group === "Done" ? "good" : "" }, row.status), row.note ? h("small", {}, row.note) : null))) : null;
  });
  // Each button opens what it is about right under it.
  const opens = (label, className, ...content) => h("details", {}, h("summary", { class: className }, ...[label].flat()), h("div", { class: "side-panel" }, ...content));
  side.replaceChildren(
    h("a", { class: "brand", href: "/" }, h("i"), "LaunchClip Studio"),
    opens("New video", "btn", pasteAsk(ASK, { label: "Ask your agent" })),
    h("nav", { class: "videos", "aria-label": "Your videos" }, list.some(Boolean) ? list : h("p", {}, "No videos yet")),
    h("div", { class: "foot" },
      h("a", { href: "/", "aria-current": now === "library" ? "page" : null }, icon("grid"), "Library"),
      phone ? opens([icon("phone"), "Film on phone"], "", phoneCode(`${phone}${location.pathname}${location.search}`)) : null));
}

/** Put the sidebar on the page. Call mark() after the address changes without a reload. */
export async function mountSide() {
  side = h("aside", { class: "sidebar", id: "side" });
  const menu = h("button", { class: "menu", type: "button", "aria-label": "Menu", "aria-controls": "side", "aria-expanded": "false", onclick: () => { const open = document.body.classList.toggle("side-open"); menu.setAttribute("aria-expanded", String(open)); } }, h("span"));
  const shade = h("div", { class: "side-shade", onclick: () => menu.click() });
  document.body.prepend(h("div", { class: "side-top" }, menu, h("a", { class: "brand", href: "/" }, h("i"), "LaunchClip Studio")), side, shade);
  side.append(h("p", { class: "wait" }, "Loading…"));
  await refresh();
}

export async function refresh() {
  const shoot = await json("/api/shoot");
  const blocks = shoot?.blocks ?? [];
  const [overviews, projects] = await Promise.all([Promise.all(blocks.map((block) => json(`/api/shoot/overview?b=${encodeURIComponent(block.key)}`))), json("/api/projects")]);
  rows = sideRows(blocks, overviews, projects?.projects ?? []);
  // Already on the tailnet, this device is the phone: nothing to point a camera at.
  phone = shoot?.tailnet ? null : shoot?.phone ?? null;
  paint();
}

/** The address moved (a step of a video): highlight its row and close the drawer. */
export function mark() {
  document.body.classList.remove("side-open");
  if (side && rows.length) paint();
}
