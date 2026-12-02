// The studio's one navigation, on every page: New video, the person's videos with where each stands,
// and the Library and Film on phone. On a phone it folds into a drawer behind a menu button.
import { h, icon } from "/static/dom.js";
import { pasteAsk } from "/static/shoot-agent.js";
import { phoneCode } from "/static/shoot-home.js";
import { currentKey, deleteWording, sideRows } from "/static/side-rows.js";

const ASK = "Plan a shoot block of short videos about <your theme>";
const json = (url) => fetch(url).then((response) => (response.ok ? response.json() : null), () => null);
let side = null, rows = [], phone = null, presenter = null;
// After the open video was deleted the page lands on /#new: read before the page rewrites its address.
let fresh = location.hash === "#new";

// Your presenter: a photo or a few seconds of you, cut out on this computer and played in the presenter formats.
function presenterPanel() {
  const status = h("p", { class: "presenter-status" }, presenter?.portrait ? "Using your presenter in the presenter formats." : "See yourself in the presenter formats: a photo, or a few seconds of video. The background is removed on this computer.");
  const input = h("input", { type: "file", accept: "image/*,video/*", hidden: true, onchange: async () => {
    const chosen = input.files?.[0];
    if (!chosen) return;
    const video = chosen.type.startsWith("video/");
    pick.disabled = true;
    status.textContent = video ? "Cutting you out of the clip… about a minute." : "Cutting you out of the photo…";
    const name = chosen.name && /\.\w+$/.test(chosen.name) ? chosen.name : `presenter.${(chosen.type.split("/")[1] || "jpg").replace("quicktime", "mov")}`;
    const response = await fetch(`/api/presenter?name=${encodeURIComponent(name)}`, { method: "POST", headers: { "Content-Type": chosen.type || "application/octet-stream" }, body: chosen }).catch(() => null);
    const result = await response?.json().catch(() => null);
    if (response?.ok) { location.reload(); return; }
    pick.disabled = false;
    status.textContent = `Not saved: ${result?.error ?? "the studio did not answer"}.`;
  } });
  const pick = h("button", { class: "btn", type: "button", onclick: () => input.click() }, presenter?.portrait ? "Use another" : "Choose a photo or clip");
  const reset = presenter?.portrait ? h("button", { class: "btn quiet", type: "button", onclick: async () => { await fetch("/api/presenter", { method: "DELETE" }).catch(() => null); location.reload(); } }, "Reset") : null;
  return [status, h("div", { class: "presenter-actions" }, pick, reset), input];
}

// Without Tailscale a phone's browser is refused the camera (it needs https), so the studio says how to get there, once.
const PHONE_ASK = "Set up filming on my phone";
function phoneSetup() {
  return [
    h("p", {}, "A phone can film for you, reading your lines off a teleprompter. It needs Tailscale, once:"),
    h("ol", { class: "phone-steps" },
      h("li", {}, "Install Tailscale on this computer and on your phone, signed in to the same account (", h("a", { href: "https://tailscale.com/download", target: "_blank", rel: "noopener" }, "tailscale.com/download"), ")."),
      h("li", {}, "In Tailscale's admin console, under DNS, turn on MagicDNS and HTTPS certificates."),
      h("li", {}, "Ask your agent, and it restarts the studio with a phone address and a QR code.")),
    pasteAsk(PHONE_ASK, { label: "Ask your agent" }),
    h("p", {}, h("a", { href: "https://github.com/ClutchCut/launchclip/blob/main/docs/guide/film-on-your-phone.md", target: "_blank", rel: "noopener" }, "The full guide"))
  ];
}

// The stage line's tail: " · ▭ 20:00", with whichever of the shape and length is known.
const SHAPES = { wide: "Wide 16:9", tall: "Tall 9:16", square: "Square" };
const facts = (row) => (row.shape || row.length ? [" ", h("span", { class: "side-facts" }, "· ", row.shape ? h("span", { class: "shape", role: "img", "aria-label": SHAPES[row.shape], title: SHAPES[row.shape] }, icon(row.shape)) : null, row.length)] : []);

function paint() {
  const now = currentKey(location);
  const on = (row) => row.key === now || row.also === now;
  // Videos by their title and stage; a block's name only tells apart two videos of the same title.
  const list = ["In progress", "Done"].map((group) => {
    const mine = rows.filter((row) => row.group === group);
    return mine.length ? h("section", {}, h("h2", {}, group), mine.map((row) => h("div", { class: "row" }, h("a", { href: row.href, "aria-current": on(row) ? "page" : null },
      h("span", {}, row.title), h("em", { class: row.group === "Done" ? "good" : "" }, row.status, ...facts(row)), row.note ? h("small", {}, row.note) : null),
      row.remove ? h("button", { class: "del", type: "button", title: "Delete", "aria-label": `Delete ${row.title}`, onclick: () => askDelete(row.key) }, icon("trash")) : null))) : null;
  });
  // Each button opens what it is about right under it.
  const opens = (label, className, ...content) => h("details", {}, h("summary", { class: className }, ...[label].flat()), h("div", { class: "side-panel" }, ...content));
  side.replaceChildren(
    h("a", { class: "brand", href: "/" }, h("i"), "LaunchClip Studio"),
    Object.assign(opens("New video", "btn", pasteAsk(ASK, { label: "Ask your agent" })), { open: fresh }),
    h("nav", { class: "videos", "aria-label": "Your videos" }, list.some(Boolean) ? list : h("p", {}, "No videos yet")),
    h("div", { class: "foot" },
      h("a", { href: "/", "aria-current": now === "library" ? "page" : null }, icon("grid"), "Library"),
      opens([icon("person"), presenter?.portrait ? "Using your presenter" : "Your presenter"], "", ...presenterPanel()),
      opens([icon("phone"), "Film on phone"], "", ...(phone ? [phoneCode(`${phone}${location.pathname}${location.search}`)] : phoneSetup()))));
  fresh = false;
}

/** Ask, then move a row's video to the Trash (key: its row key, as on the row or its review-page key). */
export function askDelete(key) {
  const row = rows.find((entry) => entry.key === key || entry.also === key);
  if (!row?.remove) return;
  const problem = h("p", { class: "error", role: "alert", hidden: true });
  const cancel = h("button", { class: "btn", type: "button", autofocus: true, onclick: () => dialog.close() }, "Cancel");
  const go = h("button", { class: "btn danger", type: "button", onclick: async () => {
    go.disabled = cancel.disabled = true;
    const response = await fetch(`/api/video?${row.remove}`, { method: "DELETE" }).catch(() => null);
    const result = await response?.json().catch(() => null);
    if (!response?.ok) { go.disabled = cancel.disabled = false; problem.hidden = false; problem.textContent = `Not deleted: ${result?.error ?? "the studio did not answer"}.`; return; }
    const open = row.key === currentKey(location) || row.also === currentKey(location);
    dialog.close();
    // The video on screen is gone: start a new one.
    if (open) { location.href = "/#new"; return; }
    await refresh();
  } }, "Delete");
  const dialog = h("dialog", { class: "confirm", "aria-labelledby": "confirm-text" }, h("p", { id: "confirm-text" }, deleteWording(row)), problem, h("div", { class: "actions" }, cancel, go));
  // The backdrop is the dialog's own box outside its content; Escape closes it by itself.
  dialog.addEventListener("click", (event) => { if (event.target === dialog && !cancel.disabled) dialog.close(); });
  dialog.addEventListener("cancel", (event) => { if (cancel.disabled) event.preventDefault(); });
  dialog.addEventListener("close", () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}

/** Put the sidebar on the page. Call mark() after the address changes without a reload. */
export async function mountSide() {
  side = h("aside", { class: "sidebar", id: "side" });
  const menu = h("button", { class: "menu", type: "button", "aria-label": "Menu", "aria-controls": "side", "aria-expanded": "false", onclick: () => { const open = document.body.classList.toggle("side-open"); menu.setAttribute("aria-expanded", String(open)); } }, h("span"));
  const shade = h("div", { class: "side-shade", onclick: () => menu.click() });
  document.body.prepend(h("div", { class: "side-top" }, menu, h("a", { class: "brand", href: "/" }, h("i"), "LaunchClip Studio")), side, shade);
  side.append(h("p", { class: "wait" }, "Loading…"));
  if (fresh) menu.click();
  await refresh();
}

export async function refresh() {
  const shoot = await json("/api/shoot");
  const blocks = shoot?.blocks ?? [];
  const [overviews, projects, own] = await Promise.all([Promise.all(blocks.map((block) => json(`/api/shoot/overview?b=${encodeURIComponent(block.key)}`))), json("/api/projects"), json("/api/presenter")]);
  presenter = own;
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
