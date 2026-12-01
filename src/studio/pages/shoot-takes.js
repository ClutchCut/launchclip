// Takes: what the footage was sorted into. Anything LaunchClip could not
// place is at the top as "Needs you", with its best guess one click away;
// under it every video's scenes with the take each one uses; beside it what
// is ready to make. Loaded on the computer running the studio only.
import { h, icon } from "/static/dom.js";

const stamp = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
const api = (path, key, extra = "") => `${path}?b=${encodeURIComponent(key)}${extra}`;
async function call(method, url, body) {
  const response = await fetch(url, { method, headers: body === undefined ? {} : { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? `the server answered ${response.status}`);
  return data;
}

export function mountTakes(root, ctx) {
  let gone = false, timer = null, playing = null, info = null, overview = null, elsewhere = null, shown = null;

  const assign = async (take, change) => { await call("POST", api("/api/shoot/assign", ctx.key), { take, ...change }); elsewhere = null; shown = null; await refresh(); };
  // One take plays at a time, from where it starts to where it ends.
  function play(take, into) {
    if (playing) { playing.pause(); playing.remove(); playing = null; }
    const video = /\.(mp4|mov|m4v|webm|mkv)$/i.test(take.file);
    playing = h(video ? "video" : "audio", { src: `/shoot/take/${take.id}?b=${encodeURIComponent(ctx.key)}#t=${take.start},${take.end}`, controls: true, autoplay: true, playsInline: true });
    into.append(playing);
  }
  const videoOf = (id) => info.videos.find((video) => video.id === id);
  const sceneLabel = (videoId, sceneId) => { const video = videoOf(videoId), index = video?.scenes.findIndex((scene) => scene.id === sceneId) ?? -1; return video && index >= 0 ? { text: `Video ${video.n} · Scene ${index + 1}`, lines: video.scenes[index].lines } : null; };
  const duration = (take) => stamp(Math.max(0, take.end - take.start));

  // Every place a take can go, by video, the nearest first.
  function chooser(take) {
    const near = take.candidates?.[0]?.video ?? take.video;
    return h("select", { class: "picker", "aria-label": `Where take ${take.id} goes`, onchange: (event) => assign(take.id, { target: event.target.value }).catch(ctx.showError) },
      h("option", { value: "", disabled: true, selected: true }, "Choose where it goes"),
      [...info.videos].sort((a, b) => (b.id === near) - (a.id === near) || a.n - b.n).map((video) => h("optgroup", { label: `Video ${video.n} · ${video.title}` },
        video.scenes.map((scene, index) => h("option", { value: `${video.id}/${scene.id}` }, `Scene ${index + 1}: ${scene.lines.slice(0, 60)}`)),
        video.broll.map((request) => h("option", { value: `${video.id}/broll/${request.id}` }, `B-roll: ${request.what.slice(0, 60)}`)))));
  }

  // A take that needs a person: what was heard, the best guess, and the two other answers.
  function needsYou(take, first) {
    const guess = take.candidates?.[0], label = guess ? (guess.scene ? sceneLabel(guess.video, guess.scene) : null) : null;
    const brollGuess = guess?.broll ? { text: `Video ${videoOf(guess.video)?.n} · B-roll`, lines: videoOf(guess.video)?.broll.find((request) => request.id === guess.broll)?.what ?? "" } : null;
    const best = label ?? brollGuess;
    const target = guess ? (guess.scene ? `${guess.video}/${guess.scene}` : `${guess.video}/broll/${guess.broll}`) : null;
    const row = h("article", { class: "need" },
      h("button", { class: "play", type: "button", title: "Play this take", "aria-label": `Play take ${take.id}`, onclick: () => play(take, row) }, icon("play")),
      h("div", { class: "said" },
        h("p", { class: "heard" }, take.heard ? `“${take.heard}”` : "No speech in this clip"),
        h("small", {}, `${take.file.split("/").pop()} · ${stamp(take.start)} to ${stamp(take.end)} · ${take.why ?? "not placed"}${best ? " · closest match below" : ""}`),
        h("div", { class: "answers" },
          best ? h("button", { class: "btn primary answer", type: "button", onclick: () => assign(take.id, { target }).catch(ctx.showError) }, h("b", {}, best.text, first ? h("kbd", {}, "Enter") : null), h("span", {}, `“${best.lines.slice(0, 70)}${best.lines.length > 70 ? "…" : ""}”`)) : null,
          elsewhere === take.id ? chooser(take) : h("button", { class: "btn", type: "button", onclick: () => { elsewhere = take.id; paint(); } }, "Somewhere else"),
          h("button", { class: "btn", type: "button", onclick: () => assign(take.id, { target: "none" }).catch(ctx.showError) }, "Leave it out", first ? h("kbd", {}, "L") : null))));
    return row;
  }

  // One scene of a video: the take it uses, what was cut from it, and its other takes behind a disclosure.
  function sceneRow(video, scene, index) {
    const takes = info.takes.filter((take) => take.status === "assigned" && take.video === video.id && take.scenes.includes(scene.id));
    const used = takes.filter((take) => scene.chosen.includes(take.id)), main = used[0];
    const pending = info.takes.some((take) => take.status === "ambiguous" && take.candidates?.some((candidate) => candidate.video === video.id && candidate.scene === scene.id));
    if (!main) return h("div", { class: "tscene missing" }, h("b", {}, `Scene ${index + 1}`), h("span", {}, pending ? "Waiting on your answer above" : "Not filmed yet"));
    const row = h("div", { class: "tscene" },
      h("b", {}, `Scene ${index + 1}`),
      h("div", { class: "said" },
        h("p", {}, main.heard ? `“${main.heard}”` : "Recorded here"),
        main.attempts ? h("small", { class: "kept" }, `Attempt ${main.attempts.kept} of ${main.attempts.count} kept. Dropped: ${main.attempts.dropped.map((attempt) => `“${attempt.heard}”`).join("; ")}`) : null,
        main.trimmed ? h("small", { class: "kept" }, `Cut off, not this scene's words: ${[main.trimmed.before, main.trimmed.after].filter(Boolean).map((text) => `“${text}”`).join("; ")}`) : null,
        used.length > 1 ? h("small", { class: "kept" }, `With ${used.length - 1} ${used.length === 2 ? "pickup" : "pickups"} after it`) : null,
        takes.length > 1 || main.by === "hand" ? h("details", {},
          h("summary", {}, takes.length > 1 ? `${takes.length} takes of this scene: ${main.mark === "good" ? "the one marked good is used" : "the last is used"}` : "Placed by hand"),
          takes.map((take) => h("div", { class: `other${scene.chosen.includes(take.id) ? " used" : ""}` },
            h("button", { class: "btn quiet", type: "button", onclick: () => play(take, row) }, icon("play"), ` ${duration(take)}`),
            h("span", {}, take.heard ? `“${take.heard.slice(0, 60)}”` : take.file.split("/").pop()),
            ["good", "redo", "pickup"].map((mark) => h("button", { class: `btn mark${take.mark === mark ? " on" : ""}`, type: "button", title: mark === "good" ? "Use this take" : mark === "redo" ? "Do not use this take" : "A part said again: used after the main take", onclick: () => assign(take.id, { mark: take.mark === mark ? null : mark }).catch(ctx.showError) }, mark)),
            h("button", { class: "btn quiet", type: "button", onclick: () => assign(take.id, { target: "none" }).catch(ctx.showError) }, "Leave out")))) : null),
      h("small", { class: "how" }, `${main.by === "hand" ? "by hand" : main.by === "studio" ? "recorded here" : `by ${main.by}`} · ${duration(main)}`),
      h("button", { class: "btn quiet", type: "button", "aria-label": `Play scene ${index + 1}`, onclick: () => play(main, row) }, icon("play")));
    return row;
  }

  function paint() {
    const { takes, report } = info;
    const open = takes.filter((take) => take.status === "ambiguous"), spare = takes.filter((take) => take.status === "unmatched" && take.why !== "left out by hand");
    const need = [...open, ...spare];
    ctx.setState(`Step 4 of 5 · ${report.assigned} ${report.assigned === 1 ? "take" : "takes"} sorted${need.length ? ` · ${need.length} ${need.length === 1 ? "needs" : "need"} you` : ""}`);
    if (!takes.length) {
      root.replaceChildren(h("main", { class: "takes" }, h("div", { class: "none" }, h("h1", {}, "No takes yet"), h("p", {}, "Takes appear here as you keep them in the teleprompter, or once you drop the files from your camera into the block and sort them."), h("p", {}, h("button", { class: "btn primary", type: "button", onclick: () => ctx.setView("film") }, "Go to Film")))));
      return;
    }
    const make = overview.make, job = overview.job?.kind === "make" ? overview.job : null;
    // The person's agent makes the videos; until it has a yes, the button goes to the Overview, which asks for it once.
    const agentReady = Boolean(overview.agent?.configured);
    const blocked = make && !make.fits ? "Not enough free disk for these videos." : null;
    const videoCard = (video) => h("div", { class: `video ${video.state}` }, h("b", {}, `Video ${video.n} · ${video.title}`),
          h("span", {}, video.kind === "faceless" ? (video.state === "made" ? "Faceless · draft made" : "Faceless · nothing to film") : video.state === "made" ? "Draft made" : `${video.filmed} of ${video.scenes} scenes${video.broll_to_film ? ` · ${video.broll_to_film} B-roll ${video.broll_to_film === 1 ? "shot" : "shots"} to film` : ""}${video.state === "waiting" && video.filmed < video.scenes ? ` · ${video.scenes - video.filmed} still to film` : video.state === "waiting" && video.why ? ` · ${video.why}` : ""}`));
    const group = (title, mine) => { const videos = overview.videos.filter(mine); return videos.length ? [h("h2", { class: "label" }, title), ...videos.map(videoCard)] : []; };
    root.replaceChildren(h("main", { class: "takes" },
      h("div", { class: "sorted" },
        need.length ? h("section", { class: "needs" }, h("h2", {}, `Needs you · ${need.length} ${need.length === 1 ? "take" : "takes"}`), h("p", { class: "lead" }, "LaunchClip could not tell where these go, and nothing is guessed. Play one and say where it belongs."), need.map((take, index) => needsYou(take, index === 0))) : h("p", { class: "lead ok" }, icon("check"), " Every take is placed. Check the scenes below, then make the videos."),
        report.videos.map((video) => { const full = videoOf(video.id); return h("section", {}, h("h2", {}, `Video ${video.n} · ${video.title}`), video.scenes.map((scene, index) => sceneRow(full, scene, index))); })),
      h("aside", { class: "ready" },
        // Three headings, so each stays true: what a make would build now (with its button), what still needs footage, what is made.
        group("Ready to make", (video) => video.state === "ready" || video.state === "changed"),
        make ? h("button", { class: "btn primary big", type: "button", disabled: Boolean(blocked) || Boolean(job?.running), onclick: () => (agentReady ? call("POST", api("/api/shoot/make", ctx.key), { only: make.ready }).then(refresh).catch(ctx.showError) : ctx.setView("overview")) }, job?.running ? "Making…" : `Make ${make.ready.length} ${make.ready.length === 1 ? "video" : "videos"}`) : h("p", { class: "lead" }, overview.videos.every((video) => video.state === "made") ? "Every video has its draft." : "Nothing can be made yet."),
        make ? h("small", { class: make.fits ? "" : "bad" }, make.line) : null,
        make && !agentReady ? h("small", {}, "Your agent makes them. The Overview asks for its yes the first time.") : null,
        blocked ? h("small", { class: "blocked" }, blocked) : null,
        job?.running ? h("p", { class: "running", role: "status" }, job.lines.at(-1) ?? "starting") : job?.error ? h("p", { class: "bad", role: "alert" }, job.error.split("\n")[0]) : job?.result ? h("p", {}, `${job.result.made.length} made${job.result.failed.length ? `, ${job.result.failed.length} failed: ${job.result.failed[0].why}` : ""}. `, h("a", { href: "?view=drafts", onclick: (event) => { event.preventDefault(); ctx.setView("drafts"); } }, "Review the drafts")) : null,
        group("Still to film", (video) => video.state === "waiting"),
        group("Made", (video) => video.state === "made"))));
  }

  async function refresh() {
    clearTimeout(timer);
    if (gone) return;
    if (document.visibilityState === "hidden") { timer = setTimeout(() => refresh().catch(ctx.showError), 4000); return; }
    [info, overview] = await Promise.all([call("GET", api("/api/shoot/takes", ctx.key)), call("GET", api("/api/shoot/overview", ctx.key))]);
    if (gone) return;
    // Drawn again only when something changed, so a take playing here is not cut off.
    const seen = JSON.stringify([info.takes.map((take) => [take.id, take.mark, take.status]), info.report.videos, overview.job?.running, overview.job?.lines?.at(-1), overview.agent?.configured]);
    if (seen !== shown) { shown = seen; paint(); }
    // A take kept on the phone arrives while this page is open: it looks again every few seconds.
    timer = setTimeout(() => refresh().catch(ctx.showError), overview.job?.running ? 1500 : 4000);
  }
  // Enter takes the first take's best guess; L leaves it out.
  const keys = (event) => {
    if (!info || event.metaKey || event.ctrlKey || event.altKey || /^(INPUT|SELECT|TEXTAREA|BUTTON|A|SUMMARY)$/.test(event.target.tagName)) return;
    const first = root.querySelector(".need");
    if (!first) return;
    if (event.key === "Enter") first.querySelector(".answer")?.click();
    else if (event.key === "l" || event.key === "L") first.querySelector(".answers .btn:last-child")?.click();
  };
  addEventListener("keydown", keys);
  root.replaceChildren(h("div", { class: "empty" }, h("h3", {}, "Reading the takes…")));
  refresh().catch(ctx.showError);
  return () => { gone = true; clearTimeout(timer); removeEventListener("keydown", keys); if (playing) playing.pause(); };
}
