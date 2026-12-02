import assert from "node:assert/strict";
import test from "node:test";
import { cardsToFilm, videoCards } from "../src/shoot/cards.js";
import { validatePlan } from "../src/shoot/plan.js";
import { samplePlan, words } from "./helpers/shoot.js";

const plan = () => validatePlan(samplePlan()).plan;
const take = (id, video, scenes, more = {}) => ({ id, file: `footage/${id}.mov`, start: 0, end: 4, source: "footage", status: "assigned", by: "slate", video, scenes, broll: null, mark: null, ...more });
const brief = (cards) => cards.map((card) => [card.n, card.id, card.source, card.state]);

test("from the plan alone: what is filmed, what is collected and what is made, in the order the viewer sees it", () => {
  const board = videoCards(plan(), "feed");
  assert.deepEqual([board.video, board.stage, board.to_film], [{ id: "feed", n: 1, title: "Three feeding mistakes", kind: "filmed" }, "plan", { total: 4, done: 0 }]);
  assert.deepEqual(brief(board.cards), [[1, "s1", "film", "to film"], [2, "s2", "film", "to film"], [3, "s2/b1", "collect", "to collect"], [4, "s3", "film", "to film"]]);
  const [first, second, broll] = board.cards;
  assert.deepEqual([first.says, first.slate, first.setup, first.shows], ["Most people overfeed in winter.", "video one, scene one", { id: "desk", where: "Desk by the window" }, "You, to camera: medium-close, Centre, eyes on the upper third"]);
  // The B-roll sits inside its line, at the phrase it plays under, and has the slate to say before filming it.
  assert.deepEqual([broll.under, broll.says, broll.shows, broll.slate], ["s2", "the scales told us", "Hay net on the hanging scales", "video one, b-roll one"]);
  assert.ok(broll.start > second.start && broll.end <= second.end, `${broll.start}–${broll.end} inside ${second.start}–${second.end}`);
  // Each card starts where the one before ended: an estimate from the words until there is a recording.
  assert.equal(second.start, first.end);
  assert.deepEqual(cardsToFilm(board.cards).map((card) => card.id), ["s1", "s2", "s2/b1", "s3"]);
  assert.throws(() => videoCards(plan(), "nope"), /no video nope/);
});

test("B-roll from the library or drawn is not on the list to film, and a faceless video is one card a sentence", () => {
  const drawn = plan();
  drawn.videos[0].scenes[1].broll = [{ id: "b1", what: "A scale tipping", why: "the point", under: "the scales told us", source: "draw" }, { id: "b2", what: "A hay barn", why: "place", under: "ninety days", source: "library" }];
  const board = videoCards(drawn, "feed");
  assert.deepEqual(brief(board.cards).filter((row) => row[2] !== "film"), [[3, "s2/b1", "graphic", "made for you"], [4, "s2/b2", "library", "found for you"]]);
  assert.deepEqual([board.to_film, board.cards[2].slate], [{ total: 3, done: 0 }, null]);

  const faceless = plan();
  faceless.videos[1].script = "A vet bill has four parts. Only one of them is the vet!";
  const voice = videoCards(faceless, "numbers");
  assert.deepEqual([brief(voice.cards), voice.to_film, cardsToFilm(voice.cards)], [[[1, "v1", "voice", "made for you"], [2, "v2", "voice", "made for you"]], { total: 0, done: 0 }, []]);
  assert.deepEqual(voice.cards.map((card) => card.says), ["A vet bill has four parts.", "Only one of them is the vet!"]);
});

test("with takes: a filmed or collected card carries the take that was kept", () => {
  const takes = [take("t1", "feed", ["s1"]), take("t2", "feed", ["s1"], { end: 6 }), take("t3", "feed", [], { broll: "b1", file: "footage/hay.mov" }), take("t9", "gate", ["s1"])];
  const board = videoCards(plan(), "feed", { takes });
  assert.deepEqual(brief(board.cards), [[1, "s1", "film", "filmed"], [2, "s2", "film", "to film"], [3, "s2/b1", "collect", "collected"], [4, "s3", "film", "to film"]]);
  // The last good take of a scene is the one kept.
  assert.deepEqual([board.cards[0].take, board.cards[2].take.file, board.to_film], [{ id: "t2", file: "footage/t2.mov", start: 0, seconds: 6, source: "footage" }, "footage/hay.mov", { total: 4, done: 2 }]);
});

test("once planned: the planned scenes are cards too, spoken cards take their real times, and B-roll joins the scene that shows it", () => {
  const said = [...words("Most people overfeed in winter.", 0), ...words("Here is what the scales told us after ninety days.", 2.4), ...words("Weigh the hay, don't guess it.", 7)];
  const story = { scenes: [
    { id: "title", module: "hook-title", insert: true, start: 0, end: 1.2, params: { headline: "Overfed" } },
    { id: "scales", module: "clip", insert: true, start: 3.6, end: 5.2, params: { media: { src: "assets/broll-b1.mp4" } } },
    { id: "rule", module: "edge-type", track: 1, start: 7, end: 9, params: { text: "WEIGH IT" } }
  ] };
  const board = videoCards(plan(), "feed", { story, words: said, takes: [take("t1", "feed", ["s1"])] });
  assert.equal(board.stage, "planned");
  // The filmed line s1 is under the title but for 0.7 s, too short to be a card: the video shows the title, once. Lines still to film keep their cards.
  assert.deepEqual(board.cards.map((card) => [card.id, card.source, card.state, card.scene, card.start, card.end]), [
    ["title", "graphic", "made for you", "title", 0, 1.2],
    ["s2", "film", "to film", null, 2.4, 6.3],
    ["s2/b1", "collect", "to collect", "scales", 3.6, 5.2],
    ["s3", "film", "to film", null, 7, 9.3],
    ["rule", "graphic", "made for you", "rule", 7, 9]
  ]);
  assert.deepEqual([board.cards[0].shows, board.cards[0].says, board.cards[2].shows], ["Overfed (hook-title)", "Most people overfeed", "Hay net on the hanging scales (clip)"]);
  assert.deepEqual(board.to_film, { total: 4, done: 1 });
  // Once filmed, a line shows where nothing covers it: before and after the B-roll, each with its take.
  const filmed = videoCards(plan(), "feed", { story, words: said, takes: [take("t1", "feed", ["s1"]), take("t2", "feed", ["s2"])] });
  assert.deepEqual(filmed.cards.filter((card) => card.take).map((card) => [card.id, card.start, card.end, card.shows, card.take.id]), [["s2", 2.4, 3.6, "You, to camera", "t2"], ["s2-2", 5.2, 6.3, "You, to camera", "t2"]]);
  // A B-roll request no planned scene shows is said to be missing from the plan; one that was collected keeps saying so.
  const without = videoCards(plan(), "feed", { story: { scenes: [story.scenes[0]] }, words: said });
  assert.deepEqual(without.cards.find((card) => card.id === "s2/b1").state, "to collect");
  const drawn = plan();
  drawn.videos[0].scenes[1].broll[0].source = "draw";
  assert.equal(videoCards(drawn, "feed", { story: { scenes: [story.scenes[0]] }, words: said }).cards.find((card) => card.id === "s2/b1").state, "not in the plan yet");

  // A faceless video: each line becomes the planned scene that covers it, and a scene with no line of its own is still a card.
  const voice = videoCards(plan(), "numbers", { words: words("A vet bill has four parts, and only one of them is the vet.", 0), story: { scenes: [{ id: "bill", module: "count-up", start: 0, end: 3, params: { label: "parts" } }, { id: "end", module: "hook-title", start: 5.5, end: 6.5, params: { headline: "Ask" } }] } });
  assert.deepEqual(voice.cards.map((card) => [card.id, card.source, card.scene, card.state, card.shows]), [["v1", "voice", "bill", "made for you", "parts (count-up)"], ["end", "graphic", "end", "made for you", "Ask (hook-title)"]]);
});

test("a scene of several sentences is one card a sentence, filmed once, with its B-roll under the sentence that says it", () => {
  const long = plan();
  long.videos[0].scenes[1] = { ...long.videos[0].scenes[1], lines: "Here is what we found. The scales told us the truth. It took ninety days." };
  const board = videoCards(long, "feed");
  assert.deepEqual(brief(board.cards).slice(1, 5), [[2, "s2", "film", "to film"], [3, "s2-2", "film", "to film"], [4, "s2/b1", "collect", "to collect"], [5, "s2-3", "film", "to film"]]);
  const [, first, second, broll] = board.cards;
  assert.deepEqual([first.says, first.slate !== null, second.says, second.slate, second.part], ["Here is what we found.", true, "The scales told us the truth.", null, 2]);
  assert.equal(broll.under, "s2-2");
  assert.ok(broll.start >= second.start && broll.end <= second.end);
  // Filmed once: the split does not add things to film.
  assert.deepEqual(cardsToFilm(board.cards).map((card) => card.id), ["s1", "s2", "s2/b1", "s3"]);
  assert.deepEqual(board.to_film, { total: 4, done: 0 });
});

test("each card says what the person captures for it: a scene's sentence cards all name the scene, a shot its request", () => {
  const p = plan();
  p.videos[0].scenes[1].lines = "Here is what the scales told us. After ninety days.";
  p.videos[0].script = "Most people overfeed in winter. Here is what the scales told us. After ninety days. Weigh the hay, don't guess it.";
  const board = videoCards(p, "feed");
  assert.deepEqual(board.cards.map((card) => [card.id, card.capture ?? null]), [["s1", { scene: "s1" }], ["s2", { scene: "s2" }], ["s2/b1", { broll: "b1" }], ["s2-2", { scene: "s2" }], ["s3", { scene: "s3" }]]);
  // Drawn and library pictures are made for the person: nothing to capture.
  p.videos[0].scenes[1].broll[0].source = "draw";
  assert.equal(videoCards(p, "feed").cards.find((card) => card.id === "s2/b1").capture, undefined);
});

test("a screen + camera video is one card a scene, recorded as screen + camera, showing what is on the screen", () => {
  const input = samplePlan();
  const feed = input.videos.find((video) => video.id === "feed");
  feed.style = "screen-camera";
  feed.scenes[0].shows = "The calculator: type 500 kg";
  const { plan } = validatePlan(input);
  const { cards, to_film } = videoCards(plan, "feed");
  const filmed = cards.filter((card) => card.source === "film");
  assert.equal(filmed.length, feed.scenes.length);
  assert.deepEqual(filmed.map((card) => card.capture), feed.scenes.map((scene) => ({ scene: scene.id, screen: true })));
  assert.equal(filmed[0].shows, "The calculator: type 500 kg");
  assert.equal(filmed[1].shows, "Your screen, with you in the corner");
  assert.equal(filmed[0].says, feed.scenes[0].lines.replace(/\s+/g, " ").trim());
  assert.equal(to_film.total, cardsToFilm(cards).length);
});

test("a scene said to camera in a Screen + camera video is filmed like any line to camera", () => {
  const input = samplePlan();
  const feed = input.videos.find((video) => video.id === "feed");
  feed.style = "screen-camera";
  feed.scenes[0].to_camera = true;
  const { plan } = validatePlan(input);
  const filmed = videoCards(plan, "feed").cards.filter((card) => card.source === "film");
  assert.ok(filmed.filter((card) => card.capture.scene === "s1").every((card) => !card.capture.screen));
  assert.ok(filmed.filter((card) => card.capture.scene !== "s1").every((card) => card.capture.screen));
});
