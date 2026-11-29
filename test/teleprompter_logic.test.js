import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_PREFS, PACE, SIZE, keyAction, pictureRects, readPrefs, sizePercent, uploadRetryDelay } from "../src/studio/pages/teleprompter-logic.js";

test("preferences come back whole, in range and of their kind, whatever was stored", () => {
  assert.deepEqual(readPrefs(null), { ...DEFAULT_PREFS });
  assert.deepEqual(readPrefs("{not json"), { ...DEFAULT_PREFS });
  assert.deepEqual(readPrefs("[1,2]"), { ...DEFAULT_PREFS });
  // The picture is behind the text unless plain black was chosen; the settings are collapsed until opened.
  assert.deepEqual([DEFAULT_PREFS.backdrop, DEFAULT_PREFS.panel, DEFAULT_PREFS.mirrorText, DEFAULT_PREFS.mirrorPreview], ["picture", false, false, true]);
  const stored = { size: 80, wpm: 200, mode: "manual", mirrorText: true, mirrorPreview: false, backdrop: "black", panel: true, clean: true, camera: "cam-1", microphone: "mic-1", at: { week: 3 } };
  assert.deepEqual(readPrefs(JSON.stringify(stored)), stored);
  // What an older page stored (no backdrop, no panel) keeps its settings and gains the defaults.
  assert.deepEqual(readPrefs(JSON.stringify({ size: 62, wpm: 160, mirrorText: true, at: { week: 1 } })), { ...DEFAULT_PREFS, size: 62, wpm: 160, mirrorText: true, at: { week: 1 } });
  const odd = readPrefs(JSON.stringify({ size: 9999, wpm: -4, mode: "voice", backdrop: "green", camera: 7, at: [1], mirrorPreview: 0 }));
  assert.deepEqual([odd.size, odd.wpm, odd.mode, odd.backdrop, odd.camera, odd.at, odd.mirrorPreview], [SIZE.max, PACE.min, "timed", "picture", "", {}, false]);
  assert.equal(readPrefs(JSON.stringify({ size: "big" })).size, DEFAULT_PREFS.size);
  assert.deepEqual([sizePercent(56), sizePercent(28), sizePercent(104)], [100, 50, 186]);
});

test("each key does one thing, and the recording keys depend on whether a take is running", () => {
  const press = (key, state = "idle", more = {}, options = {}) => keyAction({ key, ...more }, state, options);
  for (const state of ["off", "idle", "count", "rec", "done"]) assert.deepEqual([press(" ", state), press("Enter", state)], ["main", "main"], state);
  assert.deepEqual([press("r", "rec"), press("R", "count"), press("r", "idle"), press("r", "off")], ["redo", "redo", null, null]);
  assert.deepEqual([press("p", "rec"), press("P", "rec"), press("p", "count"), press("p", "idle")], ["pickup", "pickup", null, null]);
  // Escape stops a take before it does anything to the view; outside a take it leaves the clean view, and otherwise nothing.
  assert.deepEqual([press("Escape", "rec", {}, { clean: true }), press("Escape", "count"), press("Escape", "idle", {}, { clean: true }), press("Escape", "idle")], ["stop", "stop", "clean", null]);
  assert.deepEqual([press("f"), press("F", "rec"), press("F", "idle", { shiftKey: true }), press("f", "rec", { shiftKey: true })], ["clean", "clean", "fullscreen", "fullscreen"]);
  assert.deepEqual(["s", "b", "m", "v", "t"].map((key) => press(key, "rec")), ["panel", "backdrop", "mirrorText", "mirrorPreview", "mode"]);
  assert.deepEqual(["]", "[", "+", "=", "-", "_", "ArrowDown", "ArrowUp"].map((key) => press(key, "rec")), ["faster", "slower", "larger", "larger", "smaller", "smaller", "lineDown", "lineUp"]);
  // Scenes change between takes only.
  assert.deepEqual([press("ArrowRight"), press("ArrowLeft", "done"), press("ArrowRight", "rec"), press("ArrowLeft", "count")], ["nextScene", "previousScene", null, null]);
  // A key typed into a field, or with a system modifier, is not the teleprompter's.
  assert.deepEqual([press(" ", "idle", { typing: true }), press("r", "rec", { metaKey: true }), press("f", "idle", { ctrlKey: true }), press("s", "idle", { altKey: true }), press("x"), press("Tab")], [null, null, null, null, null, null]);
});

test("the kept part of the picture fills the window, and the guide marks it, in a window of any shape", () => {
  const camera = { width: 1920, height: 1080 }, round = (rect) => rect && Object.fromEntries(Object.entries(rect).map(([key, value]) => [key, Math.round(value) + 0]));
  // A wide window and a vertical video: the picture fills the height, the guide is the middle strip.
  let rects = pictureRects({ width: 1920, height: 1080 }, camera, "9:16");
  assert.deepEqual([round(rects.picture), round(rects.guide)], [{ width: 1920, height: 1080, left: 0, top: 0 }, { width: 608, height: 1080, left: 656, top: 0 }]);
  // A tall window, as on a prompter's display turned upright: the kept strip fills it, and the sides run off the edges.
  rects = pictureRects({ width: 607.5, height: 1080 }, camera, "9:16");
  assert.deepEqual([round(rects.picture), round(rects.guide)], [{ width: 1920, height: 1080, left: -656, top: 0 }, { width: 608, height: 1080, left: 0, top: 0 }]);
  // A window narrower than the kept strip: the strip is fitted to the width, never cut.
  rects = pictureRects({ width: 400, height: 1000 }, camera, "9:16");
  assert.deepEqual([round(rects.guide), Math.round(rects.picture.width)], [{ width: 400, height: 711, left: 0, top: 144 }, 1264]);
  // The guide always lies inside the view and inside the picture.
  for (const view of [{ width: 1440, height: 900 }, { width: 620, height: 1040 }, { width: 300, height: 300 }, { width: 2560, height: 600 }]) for (const aspect of ["9:16", "1:1"]) {
    const { picture, guide } = pictureRects(view, camera, aspect);
    assert.ok(guide.left >= -0.01 && guide.top >= -0.01 && guide.left + guide.width <= view.width + 0.01 && guide.top + guide.height <= view.height + 0.01, `${JSON.stringify(view)} ${aspect} in view`);
    assert.ok(guide.left >= picture.left - 0.01 && guide.left + guide.width <= picture.left + picture.width + 0.01 && Math.abs(guide.width / guide.height - (aspect === "1:1" ? 1 : 9 / 16)) < 0.001, `${JSON.stringify(view)} ${aspect} in picture`);
  }
  // A video of the camera's own shape keeps everything: the picture is shown whole and no guide is drawn.
  rects = pictureRects({ width: 1000, height: 1000 }, camera, "16:9");
  assert.deepEqual([round(rects.picture), rects.guide], [{ width: 1000, height: 563, left: 0, top: 219 }, null]);
  assert.deepEqual(pictureRects({ width: 1000, height: 1000 }, camera, null).guide, null);
  // A camera filming upright already.
  assert.equal(pictureRects({ width: 800, height: 800 }, { width: 1080, height: 1920 }, "9:16").guide, null);
  // Before the camera has a size there is nothing to place.
  assert.deepEqual(pictureRects({ width: 800, height: 600 }, { width: 0, height: 0 }, "9:16"), { picture: null, guide: null });
});

test("a kept take that did not arrive is sent again by itself while that can help, and never when the studio refused it", () => {
  // The studio was not reached, or was busy: three more tries, further apart each time, then it is left to the person.
  assert.deepEqual([0, 1, 2, 3].map((attempt) => uploadRetryDelay(attempt, null)), [2000, 5000, 15000, null]);
  for (const status of [500, 502, 503, 408, 429]) assert.equal(uploadRetryDelay(0, status), 2000, String(status));
  // Refused for what it is (not video, no such scene, too large, not this page's to write): the same answer would come back.
  for (const status of [400, 403, 404, 413, 415, 422]) assert.equal(uploadRetryDelay(0, status), null, String(status));
});
