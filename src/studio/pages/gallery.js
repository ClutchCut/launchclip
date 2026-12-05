// The gallery: every piece of the library from /api/catalogue, a section at a
// time. Only the open section is on the page, only the cards on screen hold a
// preview (LivePool caps how many), and a preview rests on a still frame until
// it is hovered or focused. The bar above the cards chooses how the previews
// are drawn: the grid's aspect, a style or colours of your own, a background.
import { clock, h, icon } from "/static/dom.js";
import { mountSide } from "/static/side.js";
import { LivePool, liveLimits } from "/static/pool.js";
import { COLOR_ROLES, loadPrefs, sampleAspect, sampleUrl, savePrefs } from "/static/prefs.js";

const main = document.getElementById("main"), nav = document.getElementById("groups"), search = document.getElementById("q"), dialog = document.getElementById("detail"), tools = document.getElementById("tools");
// A touch screen has no hover: a preview plays on a tap, one at a time. A phone also holds fewer previews.
const touch = matchMedia("(hover: none), (pointer: coarse)");
const phone = matchMedia("(max-width: 700px), (max-height: 500px) and (pointer: coarse)");
let limits = liveLimits({ width: innerWidth, height: innerHeight, coarse: touch.matches });
const pool = new LivePool(limits.limit);
let tapped = null; // the card playing after a tap
let data = null, lists = null, prefs = null, group = null;
let cards = new Map(); // id → {item, el, media}: the open section's cards
let playing = null; // the sound that is playing: {audio, button}
let storage = null;
try { storage = window.localStorage; } catch { storage = null; }

const say = (frame, type, time) => frame.contentWindow?.postMessage({ type, time }, location.origin);
const placeholder = (why) => h("div", { class: "none" }, icon("none"), h("span", {}, why));
const matches = (item, words) => words.every((word) => item.text.includes(word));
// A picked style with a theme lists only the transitions it plays (a cut always).
const themeTransitions = () => data.controls.styles.find((entry) => entry.id === prefs.style)?.transitions ?? null;
// A theme's own pieces show with that theme picked (first in the grid), or with none; another style does not offer them.
const offered = (item) => !item.theme || !prefs.style || prefs.style === item.theme;
const visible = (entry, item, words) => matches(item, words) && offered(item) && (entry.id !== "transitions" || !themeTransitions() || item.id === "cut" || themeTransitions().includes(item.id));
const words = () => search.value.toLowerCase().split(/\s+/).filter(Boolean);

// A sample is made by the server the first time it is asked for; a failure comes back as {error}.
// The page is fetched at the address the frame will load, so the frame's own load comes from the cache.
async function available(url) {
  const response = await fetch(url);
  if (response.ok) { await response.arrayBuffer(); return null; }
  const detail = await response.json().catch(() => null);
  return detail?.error ?? `The server answered ${response.status}.`;
}

function mount(card) {
  const { media, item } = card, sample = item.sample;
  if (media.dataset.live === "1") return;
  media.dataset.live = "1";
  media.classList.add("wait");
  if (sample.type === "strip") {
    const image = new Image();
    image.onload = () => { if (media.dataset.live !== "1") return; media.classList.remove("wait"); media.classList.add("fx"); media.replaceChildren(h("div", { class: "strip", style: { backgroundImage: `url("${sample.url}")`, aspectRatio: `${sample.width} / ${sample.height}` } })); };
    image.onerror = () => { media.classList.remove("wait"); media.replaceChildren(placeholder("No preview: the effect could not be drawn.")); };
    image.src = sample.url;
    return;
  }
  if (sample.type === "image") {
    // A grade or pass on one still: before on the left, after on the right; hover or tap shows all of the after.
    const after = h("img", { src: sample.url, alt: "", class: "after" });
    const before = h("img", { src: sample.before, alt: "", class: "before" });
    after.onload = () => media.classList.remove("wait");
    after.onerror = () => { media.classList.remove("wait"); media.replaceChildren(placeholder("No preview: it could not be drawn. The studio's terminal says why.")); };
    media.classList.add("compare");
    media.replaceChildren(before, after, h("span", { class: "split" }), h("span", { class: "hint" }, "before · after"));
    return;
  }
  if (sample.type === "video") {
    // A rendered example: it loops muted on the card, and a tap turns its sound on or off.
    const video = h("video", { src: sample.url, muted: true, loop: true, playsInline: true, autoplay: true, preload: "metadata" });
    video.muted = true;
    video.onloadeddata = () => media.classList.remove("wait");
    // Offline, or the published file cannot be had: the example story plays live instead.
    video.onerror = () => {
      media.classList.remove("wait");
      if (!sample.fallback) { media.replaceChildren(placeholder("No preview: the example video could not be played.")); return; }
      card.item.sample = sample.fallback;
      media.dataset.live = "0"; media.className = "media";
      mount(card);
    };
    const sound = h("button", { class: "hint", type: "button", onclick: (event) => { event.stopPropagation(); video.muted = !video.muted; sound.textContent = video.muted ? "tap for sound" : "sound on"; } }, "tap for sound");
    media.replaceChildren(video, sound);
    return;
  }
  const url = sampleUrl(sample, prefs, `bare&muted&t=${sample.t}`);
  available(url).then((error) => {
    if (!media.isConnected || media.dataset.live !== "1") return;
    if (error) { media.classList.remove("wait"); media.replaceChildren(placeholder(`No preview: ${error}`)); return; }
    const frame = h("iframe", { src: url, title: "", tabIndex: -1 });
    frame.setAttribute("aria-hidden", "true");
    // A portrait caption sample in a wide card fills the width and rests on the caption band.
    if (sample.focus && prefs.aspect === "l") Object.assign(frame.style, { height: "auto", aspectRatio: "9 / 16", top: "50%", bottom: "auto", translate: `0 -${sample.focus * 100}%` });
    // A presenter card with the example's sound: a tap on the hint plays it with sound, another mutes it.
    const sound = sample.sound ? h("button", { class: "hint", type: "button", onclick: (event) => {
      event.stopPropagation();
      const on = sound.textContent !== "sound on";
      say(frame, on ? "launchclip:unmute" : "launchclip:mute");
      if (on) say(frame, "launchclip:play");
      sound.textContent = on ? "sound on" : "tap for sound";
    } }, "tap for sound") : null;
    media.replaceChildren(frame, sound ?? h("span", { class: "hint" }, touch.matches ? "tap to play" : "hover to play"));
    media.frame = frame;
  });
}

function unmount(card) {
  const { media } = card;
  if (media.dataset.live !== "1") return;
  if (tapped === card) tapped = null;
  media.dataset.live = "0"; media.frame = null; media.hovered = false;
  media.className = "media"; media.replaceChildren();
}

addEventListener("message", (event) => {
  if (event.origin !== location.origin) return;
  for (const { media } of cards.values()) {
    if (!media?.frame || media.frame.contentWindow !== event.source) continue;
    if (event.data?.type === "launchclip:ready") { media.classList.remove("wait"); media.classList.add("ready"); if (media.hovered) say(media.frame, "launchclip:play"); }
    // A hovered card loops.
    if (event.data?.type === "launchclip:ended" && media.hovered) { say(media.frame, "launchclip:seek", 0); say(media.frame, "launchclip:play"); }
    return;
  }
});

// Cards that have rested on screen hold a preview; the rest hold nothing. A card scrolled past never loads.
const onScreen = new Set(), settling = new Map();
// Previews start one after another, a beat apart: a screenful loading in the same frame is what makes a page stutter.
const queue = [];
let pump = null;
function mountSoon(card) {
  queue.push(card);
  pump ??= setInterval(() => {
    const next = queue.shift();
    if (next && pool.has(next.item.id) && cards.get(next.item.id) === next) mount(next);
    if (!queue.length) { clearInterval(pump); pump = null; }
  }, limits.gap);
}
function letIn(card) {
  for (const id of pool.admit(card.item.id)) { const old = cards.get(id); if (old) unmount(old); }
  mountSoon(card);
}
function letGo(card) {
  clearTimeout(settling.get(card.item.id)); settling.delete(card.item.id);
  onScreen.delete(card.item.id);
  pool.release(card.item.id); unmount(card);
  // Room was made: a card still on screen that lost its preview to the cap gets it back.
  for (const id of pool.refill([...onScreen].filter((other) => !settling.has(other)))) { const waiting = cards.get(id); if (waiting) mountSoon(waiting); }
}
const near = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    const card = cards.get(entry.target.dataset.id);
    if (!card) continue;
    const id = card.item.id;
    if (!entry.isIntersecting) { letGo(card); continue; }
    onScreen.add(id);
    if (!settling.has(id) && !pool.has(id)) settling.set(id, setTimeout(() => { settling.delete(id); if (onScreen.has(id)) letIn(card); }, limits.settle));
  }
}, { rootMargin: `${limits.margin}px 0px` });

function play(card, on) {
  const { media, item } = card;
  media.hovered = on;
  if (on) for (const id of pool.admit(item.id)) { const old = cards.get(id); if (old && old !== card) unmount(old); }
  if (!media.frame) return;
  if (on) say(media.frame, "launchclip:play"); else { say(media.frame, "launchclip:pause"); say(media.frame, "launchclip:seek", item.sample.t); }
}

let flags = new Map(); // piece → {verdict, note}
const measured = new Map(); // piece → the facts the server measured

async function flag(piece, verdict, note = "") {
  const response = await fetch("/api/flags", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ piece, verdict, note, measured: measured.get(piece)?.says ?? "" }) });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error ?? "the flag was not saved");
  if (result.flag) flags.set(piece, result.flag); else flags.delete(piece);
}

// A sound row: play, what it is for, what it measures as, and one click to say it sounds right or wrong.
// A tap plays this card and stops the one that was playing; a second tap stops it.
function tap(card) {
  const strip = card.media.querySelector(".strip");
  if (tapped === card) { tapped = null; play(card, false); strip?.classList.remove("play"); card.media.classList.remove("tapped"); return; }
  if (tapped) { play(tapped, false); tapped.media.querySelector(".strip")?.classList.remove("play"); tapped.media.classList.remove("tapped"); }
  tapped = card;
  card.media.classList.add("tapped");
  if (strip) strip.classList.add("play"); else { if (card.media.dataset.live !== "1") letIn(card); play(card, true); }
}

function row(item) {
  const sample = item.sample;
  const playable = sample.type === "audio";
  const piece = playable ? sample.url.replace(/^\/sample\//, "").replace(/\.wav$/, "") : null;
  const button = playable
    ? h("button", { class: "play", type: "button", title: `Play ${item.id}`, "aria-label": `Play ${item.id}`, onclick: () => playSound(sample.url, button, status) }, icon("play"))
    : h("span", { class: "play off", title: sample.why }, icon("none"));
  const status = h("div", { class: "desc", title: item.description }, item.description || "");
  const facts = h("div", { class: "facts" }, playable ? "measuring…" : "");
  const note = h("input", { class: "flag-note", type: "text", maxLength: 300, placeholder: "What is it instead? (optional)", "aria-label": `What ${item.id} sounds like instead`, hidden: true,
    onkeydown: (event) => { if (event.key === "Enter") note.blur(); }, onchange: () => flag(piece, "wrong", note.value).catch(() => {}) });
  const right = h("button", { class: "flag right", type: "button", title: "Sounds right", "aria-label": `${item.id} sounds right`, onclick: () => set("right") }, icon("check"));
  const wrong = h("button", { class: "flag wrong", type: "button", title: "Sounds wrong", "aria-label": `${item.id} sounds wrong`, onclick: () => set("wrong") }, "✕");
  const paint = () => {
    const mine = flags.get(piece);
    right.classList.toggle("on", mine?.verdict === "right"); wrong.classList.toggle("on", mine?.verdict === "wrong");
    right.setAttribute("aria-pressed", String(mine?.verdict === "right")); wrong.setAttribute("aria-pressed", String(mine?.verdict === "wrong"));
    note.hidden = mine?.verdict !== "wrong";
    if (mine?.verdict === "wrong" && document.activeElement !== note) note.value = mine.note ?? "";
  };
  // One click flags it; the same click again takes the flag off.
  const set = (verdict) => flag(piece, flags.get(piece)?.verdict === verdict ? null : verdict, verdict === "wrong" ? note.value : "").then(() => { paint(); if (verdict === "wrong" && !note.hidden) note.focus(); }).catch((error) => { facts.textContent = error.message; });
  if (playable) {
    paint();
    const show = (fact) => { measured.set(piece, fact); facts.replaceChildren(h("span", {}, `Measured: ${fact.says}`), ...(fact.problems.length ? [h("span", { class: "off-label", title: fact.problems.join("\n") }, `does not fit its label: ${fact.problems[0]}`)] : [])); };
    if (measured.has(piece)) show(measured.get(piece));
    else soundRows.observe(Object.assign(facts, { load: () => fetch(`/api/sound?kind=${encodeURIComponent(piece.split("/")[0])}&id=${encodeURIComponent(piece.split("/")[1])}`).then((r) => (r.ok ? r.json() : Promise.reject(new Error("not measured")))).then(show).catch(() => { facts.textContent = "Could not be measured."; }) }));
  }
  return h("div", { class: "row sound", "data-id": item.id }, button,
    h("div", { class: "text" }, h("div", { class: "name" }, item.title, h("span", { class: "tag" }, item.tags[0])), status, sample.type === "none" && !group.note ? h("div", { class: "why" }, sample.why) : null, playable ? facts : null, playable ? note : null),
    playable ? h("span", { class: "flags" }, right, wrong) : null);
}
// A sound is measured when its row comes on screen (the server makes it then, one at a time, and keeps it).
const soundRows = new IntersectionObserver((entries) => { for (const entry of entries) if (entry.isIntersecting) { soundRows.unobserve(entry.target); entry.target.load(); } }, { rootMargin: "200px 0px" });

function copyButton(text, label) {
  const copy = h("button", { class: "btn copy", type: "button", title: text, onclick: async () => { await navigator.clipboard?.writeText(text).catch(() => {}); copy.textContent = "Copied"; setTimeout(() => { copy.textContent = label; }, 1200); } }, label);
  return copy;
}

function card(item) {
  const sample = item.sample;
  const media = h("div", { class: "media", "data-id": item.id });
  if (sample.type === "video" || sample.type === "image") media.style.aspectRatio = sample.native === "l" ? "16 / 9" : "9 / 16";
  else if (sample.type === "frame") media.style.aspectRatio = prefs.aspect === "l" ? "16 / 9" : "9 / 16";
  else if (sample.type === "strip") media.style.aspectRatio = `${sample.width} / ${sample.height}`;
  else media.style.aspectRatio = group.items.some((other) => other.sample.type === "video") ? "9 / 16" : group.items.some((other) => other.sample.type === "frame") ? (prefs.aspect === "l" ? "16 / 9" : "9 / 16") : "16 / 9";
  // With a mouse a click opens the detail view. By touch, a tap on the picture plays it and a tap on the text opens it.
  const el = h("button", { class: "tile", type: "button", "data-id": item.id, onclick: (event) => { if (touch.matches && sample.type !== "none" && event.target.closest(".media")) tap(entry); else open(item); } },
    media,
    h("div", { class: "body" }, h("div", { class: "name" }, item.title), item.description ? h("div", { class: "desc" }, item.description) : null,
      h("div", { class: "tags" }, item.variants?.length > 1 ? h("span", { class: "tag var" }, `${item.variants.length} variants`) : null, item.colors ? h("span", { class: "swatches" }, COLOR_ROLES.map((role) => h("i", { style: { background: item.colors[role] }, title: `${role} ${item.colors[role]}` }))) : null, item.tags.slice(0, 2).map((tag) => h("span", { class: "tag" }, tag)))));
  // A format card copies its format, ready for a topic, from the grid too (a sibling: a button cannot hold a button).
  const entry = { item, el: item.prompt ? h("div", { class: "cell" }, el, copyButton(item.prompt, "Copy format")) : el, media };
  if (sample.type === "none") media.append(placeholder(sample.why)); else near.observe(media);
  el.addEventListener("pointerenter", (event) => { if (event.pointerType === "mouse") play(entry, true); });
  el.addEventListener("pointerleave", (event) => { if (event.pointerType === "mouse") play(entry, false); });
  el.addEventListener("focus", () => { if (!touch.matches) play(entry, true); });
  el.addEventListener("blur", () => { if (!touch.matches) play(entry, false); });
  return entry;
}

function stopSound() {
  if (!playing) return;
  playing.audio.pause(); playing.button.classList.remove("on", "busy"); playing.button.replaceChildren(icon("play")); playing = null;
}

function playSound(url, button, status) {
  const same = playing?.button === button;
  stopSound();
  if (same) return;
  const audio = new Audio(url);
  playing = { audio, button };
  // The first play makes the sound (a second or two for music); the button says so.
  button.classList.add("busy"); button.replaceChildren(icon("stop"));
  const done = () => { if (playing?.audio === audio) stopSound(); };
  audio.oncanplay = () => { button.classList.remove("busy"); button.classList.add("on"); };
  audio.onended = done;
  audio.onerror = () => { done(); button.disabled = true; button.title = "This sound could not be made."; status.textContent = "This sound could not be made. The studio's terminal says why."; };
  audio.play().catch(done);
}

function open(item) {
  const stage = h("div", { class: "stage" });
  let frame = null;
  const show = (sample) => {
    frame = null;
    stage.className = "stage";
    if (!sample || sample.type === "none") { stage.replaceChildren(placeholder(sample?.why ?? "No sample story draws this variant yet.")); stage.style.aspectRatio = "16 / 9"; return; }
    if (sample.type === "strip") { const strip = h("div", { class: "strip", style: { backgroundImage: `url("${sample.url}")` } }); strip.style.setProperty("--ratio", `${sample.width} / ${sample.height}`); stage.classList.add("fx"); stage.style.aspectRatio = `${sample.width} / ${sample.height}`; stage.replaceChildren(strip); return; }
    if (sample.type === "image") {
      stage.classList.add("tall"); stage.style.aspectRatio = "";
      stage.replaceChildren(h("div", { class: "pair" }, h("figure", {}, h("img", { src: sample.before, alt: "before" }), h("figcaption", {}, "Before")), h("figure", {}, h("img", { src: sample.url, alt: "after" }), h("figcaption", {}, "After"))));
      return;
    }
    if (sample.type === "video") {
      stage.classList.add("tall"); stage.style.aspectRatio = "";
      const player = h("video", { src: sample.url, controls: true, autoplay: true, playsInline: true, loop: true });
      if (sample.fallback) player.onerror = () => show(sample.fallback);
      stage.replaceChildren(player);
      return;
    }
    const tall = sampleAspect(sample, prefs) === "p";
    stage.classList.add(tall ? "tall" : "wide");
    stage.style.aspectRatio = "";
    // Always from the beginning, whatever the card was doing.
    // On a phone the page's own play, restart and scrub (big enough for a thumb) replace the player's small bar.
    frame = h("iframe", { src: sampleUrl(sample, prefs, phone.matches ? "bare&autoplay&muted&t=0" : "autoplay&muted&t=0"), title: `${item.id} sample` });
    stage.replaceChildren(frame);
    stage.classList.toggle("bare", phone.matches);
    running = true; paintTransport();
  };
  let running = true, scrubbing = false;
  const playPause = h("button", { class: "btn", type: "button", "aria-label": "Pause", onclick: () => { if (!frame) return; running = !running; say(frame, running ? "launchclip:play" : "launchclip:pause"); paintTransport(); } }, icon("stop"));
  const scrub = h("input", { type: "range", min: 0, max: 1, step: 0.01, value: 0, "aria-label": "Position",
    oninput: () => { scrubbing = true; if (frame) say(frame, "launchclip:seek", Number(scrub.value)); stamp.textContent = clock(Number(scrub.value)); }, onchange: () => { scrubbing = false; } });
  const stamp = h("span", { class: "stamp" }, clock(0));
  function paintTransport() { playPause.replaceChildren(icon(running ? "stop" : "play")); playPause.setAttribute("aria-label", running ? "Pause" : "Play"); }
  dialog.onTime = (data) => { if (Number.isFinite(data.duration)) scrub.max = data.duration; if (!scrubbing && Number.isFinite(data.time)) { scrub.value = data.time; stamp.textContent = clock(data.time); } };
  show(item.sample);
  const restart = h("button", { class: "btn", type: "button", onclick: () => { if (frame) { say(frame, "launchclip:seek", 0); say(frame, "launchclip:play"); running = true; paintTransport(); } } }, "Restart");
  const transport = item.sample.type === "frame" ? h("div", { class: "transport" }, playPause, scrub, stamp) : null;
  const chips = (item.variants ?? []).map((name, index) => {
    const sample = item.variantSamples?.[name];
    const chip = h("button", { class: `chip${index === 0 ? " on" : ""}`, type: "button", disabled: !sample, title: sample ? "" : "No sample of this variant", onclick: () => { for (const other of chips) other.classList.toggle("on", other === chip); show(sample); } }, index === 0 ? `${name} (default)` : name);
    return chip;
  });
  // A format card hands over its format, ready for a topic; every other card its id.
  const copy = copyButton(item.prompt ?? item.id, item.prompt ? "Copy format" : "Copy id");
  dialog.replaceChildren(
    h("button", { class: "close", type: "button", "aria-label": "Close", onclick: () => dialog.close() }, "×"),
    h("div", { class: "detail" }, h("div", { class: "stage-col" }, stage, transport), h("div", { class: "info" },
      h("h3", {}, item.title),
      h("div", { class: "tags", style: { marginBottom: "10px" } }, h("span", { class: "tag" }, group.title), item.tags.map((tag) => h("span", { class: "tag" }, tag))),
      item.description ? h("p", { class: "lead" }, item.description) : null,
      item.detail ? h("p", { class: "more" }, item.detail) : null,
      item.targets ? h("p", { class: "more" }, item.targets) : null,
      item.prompt ? h("p", { class: "more" }, h("code", {}, item.prompt)) : null,
      item.source ? h("p", { class: "more" }, "Source: ", h("a", { href: item.source, target: "_blank", rel: "noopener noreferrer" }, item.source)) : null,
      h("div", { class: "actions" }, item.sample.type === "frame" ? restart : null, copy),
      item.sample.type === "frame" ? h("p", { class: "more" }, `${clock(item.sample.duration)} long. Play, pause and scrub under the picture.`) : null,
      item.colors ? [h("h4", {}, "Colours"), h("div", { class: "chips" }, COLOR_ROLES.map((role) => h("span", { class: "chip swatch" }, h("i", { style: { background: item.colors[role] } }), `${role} ${item.colors[role]}`)))] : null,
      chips.length ? [h("h4", {}, "Variants"), h("div", { class: "chips" }, chips)] : null,
      item.events?.length ? [h("h4", {}, "Events"), h("div", { class: "tags" }, item.events.map((name) => h("span", { class: "tag" }, name)))] : null,
      item.params?.length ? [h("h4", {}, "Params"), h("table", { class: "params" }, h("tbody", {}, item.params.map((param) => h("tr", {}, h("td", {}, param.name, param.required ? h("i", { title: "required" }, " *") : null), h("td", {}, [param.description.startsWith(param.type) ? "" : param.type, param.description].filter(Boolean).join(" · "))))))] : null)));
  dialog.showModal();
}
// The sample in the detail view plays round and round.
addEventListener("message", (event) => {
  const big = dialog.querySelector("iframe");
  if (event.origin !== location.origin || big?.contentWindow !== event.source) return;
  if (event.data?.type === "launchclip:ended") { say(big, "launchclip:seek", 0); say(big, "launchclip:play"); }
  if (event.data?.type === "launchclip:time" || event.data?.type === "launchclip:ready") dialog.onTime?.(event.data);
});
dialog.addEventListener("click", (event) => { if (event.target === dialog) dialog.close(); });
dialog.addEventListener("close", () => { dialog.onTime = null; dialog.replaceChildren(); });

/** Draw the open section: its matching cards and nothing else. */
function render() {
  stopSound();
  near.disconnect(); soundRows.disconnect(); pool.clear(); cards = new Map();
  for (const timer of settling.values()) clearTimeout(timer);
  settling.clear(); onScreen.clear(); queue.length = 0;
  const query = words();
  const shown = group.items.filter((item) => visible(group, item, query)).sort((a, b) => Number(Boolean(b.theme) && b.theme === prefs.style) - Number(Boolean(a.theme) && a.theme === prefs.style));
  const themed = group.id === "transitions" && themeTransitions();
  // A tab of pictures (live pages, strips or rendered videos) is a grid; sounds and profiles are rows.
  const rows = !group.items.some((item) => ["frame", "strip", "video", "image"].includes(item.sample.type));
  // Whole videos get bigger tiles than the pieces they are made of.
  const grid = h("div", { class: rows ? "grid rows" : `grid${group.id === "formats" ? " big" : ""} ${group.items.some((item) => item.sample.type === "video") ? "tall" : group.items.some((item) => item.sample.type === "frame") ? (prefs.aspect === "l" ? "wide" : "tall") : "fx"}` });
  let section = null;
  for (const item of shown) {
    if (rows) { grid.append(row(item)); continue; }
    // The Formats tab lists your saved formats, then the starters, each under its own heading.
    if (item.section && item.section !== section) grid.append(h("h3", { class: "section-head" }, section = item.section));
    const entry = card(item);
    cards.set(item.id, entry);
    grid.append(entry.el);
  }
  const footage = group.id === "modules" && shown.some((item) => item.sample.footage);
  const presenter = data.controls.presenter;
  main.replaceChildren(h("section", { class: "group", id: group.id },
    h("h2", {}, group.title, h("small", {}, query.length || themed ? `${shown.length} of ${group.items.length}` : group.items.length)),
    h("p", {}, group.blurb),
    themed ? h("p", { class: "note" }, `Only the transitions the ${prefs.style} theme plays. Pick “As designed” to see them all.`) : null,
    group.note ? h("p", { class: "note" }, group.note) : null,
    footage && !(presenter.portrait || presenter.landscape) ? h("p", { class: "note" }, "Cards tagged “over footage” show a drawn stand-in for the presenter. To see them on you, add a photo or clip under “Your presenter” in the side bar.") : null,
    shown.length ? grid : h("div", { class: "empty" }, h("h3", {}, "Nothing here matches"), h("p", {}, "Try a module id, a word from its description, a variant or a param name."))));
  for (const link of nav.children) {
    const tab = data.groups.find((entry) => entry.id === link.dataset.id);
    const count = tab.items.filter((item) => visible(tab, item, query)).length;
    link.classList.toggle("on", link.dataset.id === group.id);
    link.classList.toggle("none", !count);
    link.querySelector("b").textContent = count;
  }
  // The open section's tab is brought into view in the strip of tabs.
  nav.querySelector("a.on")?.scrollIntoView({ block: "nearest", inline: "center" });
  tools.classList.toggle("idle", !group.items.some((item) => item.sample.tune || item.sample.type === "frame"));
}

function openTab(id, { keep = false } = {}) {
  group = data.groups.find((entry) => entry.id === id) ?? data.groups[0];
  prefs = savePrefs(storage, { ...prefs, tab: group.id }, lists);
  if (tools.isConnected) buildTools();
  history.replaceState(null, "", `${location.pathname}${search.value ? `?q=${encodeURIComponent(search.value)}` : ""}#${group.id}`);
  render();
  if (!keep) scrollTo({ top: 0 });
}

function filter() {
  const query = words();
  // A search with nothing in the open section moves to the first section that has something.
  if (query.length && !group.items.some((item) => visible(group, item, query))) {
    const other = data.groups.find((entry) => entry.items.some((item) => visible(entry, item, query)));
    if (other) { openTab(other.id); return; }
  }
  openTab(group.id, { keep: true });
}

function buildTools() {
  const set = (change) => { prefs = savePrefs(storage, { ...prefs, ...change }, lists); buildTools(); render(); };
  const custom = Boolean(prefs.colors);
  const style = h("select", { "aria-label": "Style the previews are drawn in", onchange: (event) => {
    const value = event.target.value;
    if (value === "custom") { const base = data.controls.styles.find((entry) => entry.id === prefs.style)?.colors ?? { bg: "#06070d", primary: "#fdb022", accent: "#46d4ff", ink: "#06070d", paper: "#f2eee6" }; set({ style: "", colors: base }); }
    else set({ style: value, colors: null });
  } }, h("option", { value: "" }, "As designed"), data.controls.styles.map((entry) => h("option", { value: entry.id, selected: !custom && prefs.style === entry.id, title: entry.description }, entry.id)), h("option", { value: "custom", selected: custom }, "My colours…"));
  let timer = null;
  const colors = custom ? h("span", { class: "colors" }, COLOR_ROLES.map((role) => h("label", { title: role }, h("input", { type: "color", value: prefs.colors[role], "aria-label": `${role} colour`, oninput: (event) => { const next = { ...prefs.colors, [role]: event.target.value }; clearTimeout(timer); timer = setTimeout(() => { prefs = savePrefs(storage, { ...prefs, colors: next }, lists); render(); }, 350); } }), h("span", {}, role)))) : null;
  const background = h("select", { "aria-label": "Background the previews are drawn on", onchange: (event) => set({ background: event.target.value }) }, h("option", { value: "" }, "As designed"), data.controls.backgrounds.map((id) => h("option", { value: id, selected: prefs.background === id }, id)));
  // The characters can be drawn several ways (flat, stick, chibi…): asked for on their tab only.
  const drawing = h("select", { "aria-label": "How the characters are drawn", onchange: (event) => set({ drawing: event.target.value }) }, h("option", { value: "" }, "flat"), (data.controls.drawings ?? []).filter((id) => id !== "flat").map((id) => h("option", { value: id, selected: prefs.drawing === id }, id)));
  const seg = (value, label) => h("button", { type: "button", class: prefs.aspect === value ? "on" : "", "aria-pressed": String(prefs.aspect === value), onclick: () => set({ aspect: value }) }, label);
  const changed = prefs.style || prefs.colors || prefs.background || prefs.drawing;
  tools.replaceChildren(...[
    h("label", {}, h("span", {}, "Style"), style), colors,
    h("label", {}, h("span", {}, "Background"), background),
    prefs.tab === "characters" ? h("label", {}, h("span", {}, "Drawing"), drawing) : null,
    changed ? h("button", { class: "btn quiet", type: "button", onclick: () => set({ style: "", colors: null, background: "", drawing: "" }) }, "Reset") : null,
    h("span", { class: "grow" }),
    h("span", { class: "seg", role: "group", "aria-label": "Card shape" }, seg("p", "9:16"), seg("l", "16:9"))
  ].filter(Boolean));
}

async function start() {
  const response = await fetch("/api/catalogue");
  data = await response.json();
  if (!response.ok) throw new Error(data.error ?? "the catalogue could not be read");
  for (const entry of data.groups) for (const item of entry.items) item.text = [item.id, item.title, item.description, item.detail, ...(item.tags ?? []), ...(item.variants ?? []), ...(item.params ?? []).map((param) => param.name), ...(item.aliases ?? []), entry.title].join(" ").toLowerCase();
  flags = new Map((await fetch("/api/flags").then((r) => r.json()).catch(() => ({ flags: [] }))).flags.map((entry) => [entry.piece, entry]));
  lists = { styles: data.controls.styles.map((entry) => entry.id), backgrounds: data.controls.backgrounds, drawings: data.controls.drawings ?? [], tabs: data.groups.map((entry) => entry.id) };
  prefs = loadPrefs(storage, lists);
  nav.replaceChildren(...data.groups.map((entry) => h("a", { href: `#${entry.id}`, "data-id": entry.id, onclick: (event) => { event.preventDefault(); openTab(entry.id); } }, entry.title, h("b", {}, entry.items.length))));
  search.value = new URLSearchParams(location.search).get("q") ?? "";
  search.addEventListener("input", filter);
  buildTools();
  const wanted = location.hash.slice(1);
  openTab(lists.tabs.includes(wanted) ? wanted : prefs.tab || lists.tabs[0]);
  if (search.value) filter();
}

addEventListener("keydown", (event) => {
  if (event.key === "/" && document.activeElement !== search && !dialog.open && !/^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName ?? "")) { event.preventDefault(); search.focus(); search.select(); }
  if (event.key === "Escape" && document.activeElement === search) { search.value = ""; filter(); search.blur(); }
});
// A tab left in the background holds no previews.
document.addEventListener("visibilitychange", () => { if (document.hidden) { stopSound(); for (const entry of cards.values()) unmount(entry); pool.clear(); } else if (group) render(); });

// A phone turned on its side, or a window made narrow: the limits follow.
addEventListener("resize", () => { limits = liveLimits({ width: innerWidth, height: innerHeight, coarse: touch.matches }); pool.max = limits.limit; });

mountSide();
start().catch((error) => { main.replaceChildren(h("div", { class: "empty" }, h("h3", {}, "The library could not be loaded"), h("p", {}, error.message))); });
