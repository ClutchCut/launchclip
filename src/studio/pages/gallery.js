// The gallery: every piece of the library from /api/catalogue, grouped, with a
// sample per tile. A sample is asked for when its tile nears the screen, and a
// played page is dropped again when it is far from it.
import { h, icon } from "/static/dom.js";

const main = document.getElementById("main"), nav = document.getElementById("groups"), search = document.getElementById("q"), dialog = document.getElementById("detail");
const tiles = []; // {item, group, el, text}
let playing = null; // the sound that is playing: {audio, button}

const frameUrl = (sample, extra = "") => `${sample.url}?${extra}t=${sample.t}`;
const say = (frame, type, time) => frame.contentWindow?.postMessage({ type, time }, location.origin);

function placeholder(why) {
  return h("div", { class: "none" }, icon("none"), h("span", {}, why));
}

// A sample is made by the server the first time it is asked for; a failure comes back as {error}.
async function available(url) {
  const response = await fetch(url, { method: "HEAD" });
  if (response.ok) return null;
  const detail = await fetch(url).then((r) => r.json()).catch(() => null);
  return detail?.error ?? `The server answered ${response.status}.`;
}

function mountFrame(media, sample) {
  media.classList.add("wait");
  available(sample.url).then((error) => {
    if (!media.isConnected || media.dataset.live !== "1") return;
    if (error) { media.classList.remove("wait"); media.replaceChildren(placeholder(`No preview: ${error}`)); return; }
    const frame = h("iframe", { src: frameUrl(sample, "bare&muted&"), title: "", tabIndex: -1, loading: "lazy" });
    if (sample.focus) Object.assign(frame.style, { height: "auto", aspectRatio: `${sample.width} / ${sample.height}`, top: "50%", bottom: "auto", translate: `0 -${sample.focus * 100}%` });
    frame.setAttribute("aria-hidden", "true");
    media.append(frame, h("span", { class: "hint" }, "hover to play"));
    media.frame = frame;
  });
}

function mountStrip(media, sample) {
  media.classList.add("wait");
  const image = new Image();
  image.onload = () => { media.classList.remove("wait"); media.classList.add("fx"); media.append(h("div", { class: "strip", style: { backgroundImage: `url("${sample.url}")`, aspectRatio: `${sample.width} / ${sample.height}` } })); };
  image.onerror = () => { media.classList.remove("wait"); media.replaceChildren(placeholder("No preview: the effect could not be drawn.")); };
  image.src = sample.url;
}

addEventListener("message", (event) => {
  if (event.origin !== location.origin) return;
  // The sample in the detail view plays round and round.
  const big = dialog.querySelector("iframe");
  if (big?.contentWindow === event.source) { if (event.data?.type === "launchclip:ended") { say(big, "launchclip:seek", 0); say(big, "launchclip:play"); } return; }
  for (const { el } of tiles) {
    const media = el.media;
    if (!media?.frame || media.frame.contentWindow !== event.source) continue;
    if (event.data?.type === "launchclip:ready") { media.classList.remove("wait"); media.classList.add("ready"); }
    // A hovered tile loops.
    if (event.data?.type === "launchclip:ended" && media.hovered) { say(media.frame, "launchclip:seek", 0); say(media.frame, "launchclip:play"); }
    return;
  }
});

const near = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    const media = entry.target, sample = media.sample;
    if (entry.isIntersecting && media.dataset.live !== "1") {
      media.dataset.live = "1";
      if (sample.type === "frame") mountFrame(media, sample); else mountStrip(media, sample);
    } else if (!entry.isIntersecting && media.dataset.live === "1" && sample.type === "frame") {
      // Far off screen: the page and its timeline are let go.
      media.dataset.live = "0"; media.frame = null; media.className = "media"; media.replaceChildren();
    }
  }
}, { rootMargin: "500px 0px" });

function tile(item, group) {
  const sample = item.sample;
  const variants = item.variants?.length > 1 ? h("span", { class: "tag var" }, `${item.variants.length} variants`) : null;
  if (group.id === "sound") {
    const button = h("button", { class: "play", type: "button", disabled: sample.type !== "audio", title: sample.type === "audio" ? `Play ${item.id}` : sample.why, "aria-label": `Play ${item.id}`, onclick: () => playSound(sample.url, button) }, icon("play"));
    return h("div", { class: "row" }, button, h("div", { class: "text" }, h("div", { class: "name" }, item.title), h("div", { class: "desc", title: item.description }, item.description || sample.why || "")), h("span", { class: "tag" }, item.tags[0]));
  }
  const media = h("div", { class: "media" });
  media.sample = sample;
  if (sample.type === "none") media.append(placeholder(sample.why)); else near.observe(media);
  const el = h("button", { class: "tile", type: "button", onclick: () => open(item, group) },
    media,
    h("div", { class: "body" }, h("div", { class: "name" }, item.title), h("div", { class: "desc" }, item.description || " "), h("div", { class: "tags" }, variants, item.tags.slice(0, 3).map((tag) => h("span", { class: "tag" }, tag)))));
  el.media = media;
  el.addEventListener("pointerenter", () => { media.hovered = true; if (media.frame) say(media.frame, "launchclip:play"); });
  el.addEventListener("pointerleave", () => { media.hovered = false; if (media.frame) { say(media.frame, "launchclip:pause"); say(media.frame, "launchclip:seek", sample.t); } });
  return el;
}

function playSound(url, button) {
  const same = playing?.button === button;
  if (playing) { playing.audio.pause(); playing.button.classList.remove("on"); playing.button.replaceChildren(icon("play")); playing = null; }
  if (same) return;
  const audio = new Audio(url);
  playing = { audio, button };
  button.classList.add("on"); button.replaceChildren(icon("stop"));
  const done = () => { if (playing?.audio === audio) { button.classList.remove("on"); button.replaceChildren(icon("play")); playing = null; } };
  audio.onended = done;
  audio.onerror = () => { done(); button.disabled = true; button.title = "This sound could not be made."; };
  audio.play().catch(done);
}

function open(item, group) {
  const stage = h("div", { class: "stage" });
  const show = (sample) => {
    stage.replaceChildren();
    if (!sample || sample.type === "none") stage.append(placeholder(sample?.why ?? "No sample story draws this variant yet."));
    else if (sample.type === "frame") stage.append(h("iframe", { src: frameUrl(sample, "autoplay&muted&"), title: `${item.id} sample` }));
    else if (sample.type === "strip") { const strip = h("div", { class: "strip", style: { backgroundImage: `url("${sample.url}")` } }); strip.style.setProperty("--ratio", `${sample.width} / ${sample.height}`); stage.append(strip); }
    stage.classList.toggle("fx", sample?.type === "strip");
  };
  show(item.sample);
  const chips = (item.variants ?? []).map((name, index) => {
    const sample = item.variantSamples?.[name];
    const chip = h("button", { class: `chip${index === 0 ? " on" : ""}`, type: "button", disabled: !sample, title: sample ? "" : "No sample of this variant", onclick: () => { for (const other of chips) other.classList.toggle("on", other === chip); show(sample); } }, index === 0 ? `${name} (default)` : name);
    return chip;
  });
  const copy = h("button", { class: "btn copy", type: "button", onclick: async () => { await navigator.clipboard?.writeText(item.id).catch(() => {}); copy.textContent = "Copied"; setTimeout(() => { copy.textContent = "Copy id"; }, 1200); } }, "Copy id");
  dialog.replaceChildren(
    h("button", { class: "close", type: "button", "aria-label": "Close", onclick: () => dialog.close() }, "×"),
    h("div", { class: "detail" }, stage, h("div", { class: "info" },
      h("h3", {}, item.title),
      h("div", { class: "tags", style: { marginBottom: "10px" } }, h("span", { class: "tag" }, group.title), item.tags.map((tag) => h("span", { class: "tag" }, tag))),
      item.description ? h("p", { class: "lead" }, item.description) : null,
      item.detail ? h("p", { class: "more" }, item.detail) : null,
      copy,
      chips.length ? [h("h4", {}, "Variants"), h("div", { class: "chips" }, chips)] : null,
      item.events?.length ? [h("h4", {}, "Events"), h("div", { class: "tags" }, item.events.map((name) => h("span", { class: "tag" }, name)))] : null,
      item.params?.length ? [h("h4", {}, "Params"), h("table", { class: "params" }, h("tbody", {}, item.params.map((param) => h("tr", {}, h("td", {}, param.name, param.required ? h("i", { title: "required" }, " *") : null), h("td", {}, [param.description.startsWith(param.type) ? "" : param.type, param.description].filter(Boolean).join(" · "))))))] : null)));
  dialog.showModal();
}
dialog.addEventListener("click", (event) => { if (event.target === dialog) dialog.close(); });
dialog.addEventListener("close", () => dialog.replaceChildren());

function filter() {
  const words = search.value.toLowerCase().split(/\s+/).filter(Boolean);
  const counts = new Map();
  for (const entry of tiles) {
    const on = words.every((word) => entry.text.includes(word));
    entry.el.hidden = !on;
    if (on) counts.set(entry.group.id, (counts.get(entry.group.id) ?? 0) + 1);
  }
  let any = false;
  for (const section of main.querySelectorAll(".group")) {
    const count = counts.get(section.id) ?? 0;
    section.hidden = !count; any ||= count > 0;
    section.querySelector("h2 small").textContent = count;
    const link = nav.querySelector(`a[href="#${section.id}"]`);
    link.querySelector("b").textContent = count; link.classList.toggle("none", !count);
  }
  document.getElementById("nothing").hidden = any;
  history.replaceState(null, "", words.length ? `?q=${encodeURIComponent(search.value)}${location.hash}` : `${location.pathname}${location.hash}`);
}

async function start() {
  const response = await fetch("/api/catalogue");
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? "the catalogue could not be read");
  main.replaceChildren();
  for (const group of data.groups) {
    const grid = h("div", { class: group.id === "sound" ? "grid rows" : "grid" });
    for (const item of group.items) {
      const el = tile(item, group);
      tiles.push({ item, group, el, text: [item.id, item.description, item.detail, ...(item.tags ?? []), ...(item.variants ?? []), ...(item.params ?? []).map((param) => param.name), group.title].join(" ").toLowerCase() });
      grid.append(el);
    }
    main.append(h("section", { class: "group", id: group.id }, h("h2", {}, group.title, h("small", {}, group.items.length)), h("p", {}, group.blurb), grid));
    nav.append(h("a", { href: `#${group.id}` }, group.title, h("b", {}, group.items.length)));
  }
  main.append(h("div", { class: "empty", id: "nothing", hidden: true }, h("h3", {}, "Nothing matches"), h("p", {}, "Try a module id, a word from its description, a variant or a param name.")));
  search.value = new URLSearchParams(location.search).get("q") ?? "";
  search.addEventListener("input", filter);
  if (search.value) filter();
  // The section in view is marked in the bar.
  const spy = new IntersectionObserver((entries) => {
    for (const entry of entries) if (entry.isIntersecting) for (const link of nav.children) link.classList.toggle("on", link.getAttribute("href") === `#${entry.target.id}`);
  }, { rootMargin: "-110px 0px -70% 0px" });
  for (const section of main.querySelectorAll(".group")) spy.observe(section);
  // A link to a section was opened before the section existed.
  if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
}

addEventListener("keydown", (event) => {
  if (event.key === "/" && document.activeElement !== search && !dialog.open) { event.preventDefault(); search.focus(); search.select(); }
  if (event.key === "Escape" && document.activeElement === search) { search.value = ""; filter(); search.blur(); }
});

start().catch((error) => { main.replaceChildren(h("div", { class: "empty" }, h("h3", {}, "The library could not be loaded"), h("p", {}, error.message))); });
