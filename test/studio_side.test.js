import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { currentKey, deleteWording, sideRows, videoLength, videoShape, videoStatus } from "../src/studio/pages/side-rows.js";

test("a video's place in the sidebar: the step it is on, and a click that opens that step", () => {
  const filmed = { id: "a", kind: "filmed", scenes: 3, filmed: 0, state: "waiting", render: null };
  assert.deepEqual(videoStatus(filmed), ["Storyboard", "storyboard", false]);
  assert.deepEqual(videoStatus({ ...filmed, filmed: 1 }), ["1 of 3 captured", "storyboard", false]);
  assert.deepEqual(videoStatus({ ...filmed, filmed: 3, state: "ready" }), ["Ready to make", "storyboard", false]);
  assert.deepEqual(videoStatus({ ...filmed, filmed: 3, render: "videos/a/renders/x.mp4" }, { drafts: 1 }), ["Review", "draft", false]);
  assert.deepEqual(videoStatus({ ...filmed, filmed: 3, render: "x" }, { drafts: 2 }), ["2 drafts", "draft", false]);
  assert.deepEqual(videoStatus({ ...filmed, render: "x" }, { drafts: 2, approved: true }), ["Approved", "draft", true]);
  assert.deepEqual(videoStatus({ id: "b", kind: "faceless", scenes: 0, filmed: 0, state: "ready", render: null }), ["Ready to make", "storyboard", false]);
});

test("the sidebar lists each block's videos, a block with no plan yet, and projects made outside a block", () => {
  const blocks = [{ key: "week", name: "week" }, { key: "next", name: "next" }];
  const overviews = [{ videos: [{ id: "a", title: "First", kind: "filmed", scenes: 2, filmed: 1, render: null }, { id: "b", title: "Second", kind: "faceless", scenes: 0, filmed: 0, render: "r" }] }, { title: "Next theme", videos: [] }];
  const projects = [{ key: "week/videos/b", name: "week/videos/b", drafts: 1, approved: true }, { key: "promo", name: "promo", open: 2, latest: {} }];
  assert.deepEqual(sideRows(blocks, overviews, projects).map(({ group, title, status, href, key }) => [group, title, status, href, key]), [
    ["In progress", "First", "1 of 2 captured", "/shoot?b=week&view=storyboard&v=a", "v:week/a"],
    ["Done", "Second", "Approved", "/shoot?b=week&view=draft&v=b", "v:week/b"],
    ["In progress", "Next theme", "Storyboard", "/shoot?b=next", "b:next"],
    ["In progress", "promo", "2 open notes", "/review?p=promo", "p:promo"]
  ]);
  // A video made from a prompt opens on the Storyboard page until it is rendered, and is the same row there.
  const agent = sideRows([], [], [{ key: ".launchclip/agent-x", name: "X", planned: "2026-12-02T10:00:00Z" }])[0];
  assert.deepEqual([agent.status, agent.href, agent.also], ["Storyboard", "/shoot?b=.launchclip%2Fagent-x&view=storyboard&v=video", "v:.launchclip/agent-x/video"]);
  assert.equal(sideRows([], [], [{ key: ".launchclip/agent-x", name: "X", planned: "t", latest: {} }])[0].href, "/review?p=.launchclip%2Fagent-x");
  // A block at the top of the folder: its videos are videos/<id>.
  assert.deepEqual(sideRows([{ key: ".", name: "here" }], [{ videos: [] }], [{ key: "videos/a", name: "videos/a" }]).map((row) => row.key), ["b:."]);
});

test("a row's shape and length: from the storyboard's size, else the plan's aspect, and nothing when neither says", () => {
  assert.deepEqual([videoShape({ width: 1920, height: 1080 }), videoShape({ width: 1080, height: 1920 }), videoShape({ width: 1080, height: 1080 })], ["wide", "tall", "square"]);
  assert.equal(videoShape({ width: 1080 }, "16:9"), "wide");
  assert.equal(videoShape(null, "9:16"), "tall");
  assert.equal(videoShape({}, undefined), null);
  assert.equal(videoShape(null, "nonsense"), null);
  assert.deepEqual([videoLength(44.2), videoLength(1200), videoLength(59.6), videoLength(null), videoLength(0)], ["0:44", "20:00", "1:00", null, null]);
  const [row] = sideRows([{ key: "week", name: "week" }], [{ aspect: "16:9", videos: [{ id: "a", title: "A", kind: "faceless", scenes: 2, state: "waiting" }] }], [{ key: "week/videos/a", name: "A", seconds: 44 }]);
  assert.deepEqual([row.shape, row.length], ["wide", "0:44"]);
  const [own] = sideRows([], [], [{ key: "solo", name: "Solo" }]);
  assert.deepEqual([own.shape, own.length], [null, null]);
});

test("the row the address is on", () => {
  assert.equal(currentKey({ pathname: "/shoot", search: "?b=week&view=capture&v=a" }), "v:week/a");
  assert.equal(currentKey({ pathname: "/shoot", search: "?b=next" }), "b:next");
  assert.equal(currentKey({ pathname: "/review", search: "?p=promo" }), "p:promo");
  assert.equal(currentKey({ pathname: "/", search: "" }), "library");
});

test("every studio page has the sidebar and no second row of section tabs or video picker", async () => {
  const page = (name) => readFile(new URL(`../src/studio/pages/${name}`, import.meta.url), "utf8");
  for (const name of ["gallery.html", "review.html", "shoot.html"]) assert.doesNotMatch(await page(name), /class="tabs"|class="picker"/, name);
  for (const name of ["gallery.js", "review.js", "shoot.js"]) assert.match(await page(name), /\/static\/side\.js/, name);
});

test("videos are listed by title; a block's name shows only to tell two of the same title apart", () => {
  const blocks = [{ key: "a", name: "block-a" }, { key: "b", name: "block-b" }];
  const overviews = [{ videos: [{ id: "x", title: "Same", kind: "faceless" }, { id: "y", title: "Own", kind: "faceless" }] }, { videos: [{ id: "x", title: "Same", kind: "faceless" }] }];
  assert.deepEqual(sideRows(blocks, overviews, []).map((row) => [row.title, row.note]), [["Same", "block-a"], ["Own", null], ["Same", "block-b"]]);
});

test("the sidebar's Library, presenter and Film on phone carry icons, and New video is not a main button", async () => {
  const side = await readFile(new URL("../src/studio/pages/side.js", import.meta.url), "utf8");
  assert.match(side, /icon\("grid"\), "Library"/);
  assert.match(side, /icon\("phone"\), "Film on phone"/);
  assert.doesNotMatch(side, /"New video", "btn primary"/);
});

test("each row says what Delete removes, and the dialog says so in plain words", () => {
  const blocks = [{ key: "week", name: "week" }, { key: "solo", name: "solo" }, { key: "next", name: "next" }];
  const overviews = [{ videos: [{ id: "a", title: "First", kind: "faceless", scenes: 0 }, { id: "b", title: "Second", kind: "faceless", scenes: 0 }] }, { videos: [{ id: "c", title: "Only one", kind: "faceless", scenes: 0 }] }, { title: "Next theme", videos: [] }];
  const rows = sideRows(blocks, overviews, [{ key: "my promo", name: "my promo" }, { key: ".", name: "here" }]);
  assert.deepEqual(rows.map((row) => [row.title, row.remove, row.last ?? false]), [
    ["First", "b=week&v=a", false], ["Second", "b=week&v=b", false], ["Only one", "b=solo&v=c", true], ["Next theme", "b=next", true], ["my promo", "p=my%20promo", false], ["here", null, false]
  ]);
  const say = (title) => deleteWording(rows.find((row) => row.title === title));
  assert.equal(say("First"), "Delete First? The project folder moves to the Trash, so you can restore it from there.");
  assert.equal(say("Only one"), "Delete Only one? The project folder moves to the Trash, so you can restore it from there. It is the last video of solo, so the shoot block folder goes with it.");
  assert.equal(say("Next theme"), "Delete Next theme? The shoot block folder moves to the Trash, so you can restore it from there.");
  assert.equal(say("my promo"), "Delete my promo? The project folder moves to the Trash, so you can restore it from there.");
});
