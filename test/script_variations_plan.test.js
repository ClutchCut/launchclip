// What a set of script variations is dealt (kit/core/script-variations.mjs, story-shapes.mjs).
import assert from "node:assert/strict";
import test from "node:test";
import { chooseScriptPlan, SCRIPT_SKELETONS } from "@launchclip/core/script-formats.mjs";
import { FACTUAL_SHAPE_IDS, STORY_SHAPES, everydayShape, topicKind } from "@launchclip/core/story-shapes.mjs";
import { COMIC_DEVICES, ENDINGS, OPENINGS, SPARE_VARIATIONS, TONES, planVariations, variationRuleLines, variationSchema, variationWriterText } from "@launchclip/core/script-variations.mjs";

const dealt = (plan) => [...plan.slots, ...plan.spares];

test("every story shape is a script skeleton whose shares add up, with tones and leads that exist", () => {
  for (const [id, shape] of Object.entries(STORY_SHAPES)) {
    assert.equal(SCRIPT_SKELETONS[id], shape);
    assert.ok(Math.abs(shape.beats.reduce((sum, beat) => sum + beat.share, 0) - 1) < 0.011, id);
    assert.equal(new Set(shape.beats.map((beat) => beat.id)).size, shape.beats.length, id);
    assert.ok(shape.tones.every((tone) => TONES[tone]), id);
    assert.ok(shape.hook && shape.leads.length && shape.suits.length, id);
    assert.ok(shape.beats.some((beat) => beat.id === "payoff"), id);
  }
});

test("a set differs in kind, the same seed deals the same hand, and another seed deals another", () => {
  const options = { topic: "Moving house with a cat", seed: "one" };
  const plan = planVariations(options);
  assert.equal(plan.slots.length, 3);
  assert.equal(plan.spares.length, SPARE_VARIATIONS);
  assert.equal(new Set(dealt(plan).map((slot) => slot.shape)).size, dealt(plan).length);
  assert.equal(new Set(plan.slots.map((slot) => slot.lead)).size, 3);
  assert.equal(new Set(plan.slots.map((slot) => slot.opening)).size, 3);
  assert.equal(new Set(plan.slots.map((slot) => slot.ending)).size, 3);
  assert.equal(new Set(plan.slots.map((slot) => slot.tone)).size, 3);
  assert.deepEqual(planVariations(options), plan);
  assert.notDeepEqual(dealt(planVariations({ ...options, seed: "two" })).map((slot) => slot.shape), dealt(plan).map((slot) => slot.shape));
});

test("a how or why topic is told through facts, with no plot, comic engine or dealt opening on top, and two stories are pitched last", () => {
  const plan = planVariations({ topic: "Why popcorn pops" });
  assert.equal(plan.slots[0].shape, "said-straight");
  const facts = dealt(plan).slice(0, -2);
  assert.ok(facts.every((slot) => FACTUAL_SHAPE_IDS.includes(slot.shape)));
  assert.equal(dealt(plan).at(-2).shape, 'own-doing');
  assert.ok(!FACTUAL_SHAPE_IDS.includes(dealt(plan).at(-1).shape));
  assert.match(variationWriterText(plan, { spares: plan.spares }), /bring this subject on themselves/);
  assert.doesNotMatch(variationWriterText(planVariations({ topic: "Moving house with a cat" })), /bring this subject on themselves/);
  assert.ok(facts.every((slot) => !slot.device && !slot.opening && !slot.ending && !slot.places.length));
  const rules = variationRuleLines(plan, facts).join("\n");
  assert.match(rules, /No plot\./);
  assert.doesNotMatch(rules, /Someone, now: by/);
  const story = planVariations({ topic: "Moving house with a cat" });
  assert.ok(dealt(story).every((slot) => !FACTUAL_SHAPE_IDS.includes(slot.shape) && OPENINGS[slot.opening] && ENDINGS[slot.ending]));
  assert.match(variationRuleLines(story, dealt(story)).join("\n"), /Someone, now: by 5 s/);
});

test("a tone holds for the whole set; funny stories get a comic engine; the wrong tone for a hard subject is refused with the reason", () => {
  const funny = planVariations({ topic: "Moving house with a cat", tone: "funny" });
  assert.ok(dealt(funny).every((slot) => slot.tone === "funny" && COMIC_DEVICES[slot.device]));
  assert.throws(() => planVariations({ topic: "Supporting a friend after someone dies", tone: "funny" }), /does not suit this topic: the brief says "friend after someone dies".*--topic-kind general/);
  assert.throws(() => planVariations({ topic: "x", tone: "zany" }), /--tone must be auto or one of funny/);
  assert.throws(() => planVariations({ topic: "x", count: 9 }), /--count/);
  assert.throws(() => planVariations({ topic: "x", duration: 400 }), /10 to 90/);
});

test("a product gets one script that starts from the grudge it settles, a sensitive topic is never funny, and a wrong reading can be overridden", () => {
  const product = planVariations({ topic: "Launch our app for invoice approvals" });
  assert.equal(product.kind, "product");
  assert.equal(product.slots[0].shape, "getting-away");
  assert.match(variationWriterText(product, { spares: product.spares }), /Script a is always one of them/);
  const quiet = planVariations({ topic: "Living with dementia" });
  assert.equal(quiet.kind, "sensitive");
  assert.ok(dealt(quiet).every((slot) => ["warm", "plain"].includes(slot.tone) && !slot.device && !slot.places.length));
  assert.match(variationRuleLines(quiet).join("\n"), /Handle with care/);
  assert.deepEqual(topicKind("Living with dementia", { kind: "general" }), { kind: "general", why: "--topic-kind" });
  assert.equal(topicKind("How tides work", { product: true }).kind, "product");
  assert.throws(() => topicKind("x", { kind: "odd" }), /--topic-kind must be/);
});

test("what recent scripts used is dealt last and named to the writer", () => {
  const topic = "Moving house with a cat";
  const first = planVariations({ topic, seed: "s" });
  const history = first.slots.map((slot) => ({ ...slot, device: slot.device, place: slot.places[0], names: ["Odette"], gag: "kettle", first: "The kettle knew." }));
  const next = planVariations({ topic, seed: "s", history });
  const used = new Set(first.slots.map((slot) => slot.shape));
  assert.ok(next.slots.filter((slot) => used.has(slot.shape)).length <= 1);
  const rules = variationRuleLines(next).join("\n");
  assert.match(rules, /not again: Odette/);
  assert.match(rules, /ran on: kettle/);
  assert.match(rules, /"The kettle knew\."/);
});

test("the word budget is the clock's, and every field of the answer is required", () => {
  const plan = planVariations({ topic: "How tides work", duration: 35 });
  assert.deepEqual(plan.words, { target: 72, ceiling: 84, wpm: 150 });
  const { items } = variationSchema().properties.scripts;
  assert.deepEqual(items.required, Object.keys(items.properties));
});

test("make tells a short how or why topic through a fact; a lesson, an explicit format or a longer video keeps its order", () => {
  const plan = (prompt, overrides) => chooseScriptPlan({ prompt, duration: 30, aspect: "9:16", ...overrides });
  const chosen = plan("Why does bread rise?");
  assert.ok(FACTUAL_SHAPE_IDS.includes(chosen.skeleton) && chosen.skeleton !== "true-tale", chosen.skeleton);
  assert.equal(chosen.format, "explainer");
  assert.equal(plan("Why does bread rise?").skeleton, chosen.skeleton);
  for (const [prompt, overrides] of [["Why does bread rise? A lesson for year 7", {}], ["Why does bread rise?", { format: "explainer" }], ["Why does bread rise?", { duration: 240 }]]) assert.equal(plan(prompt, overrides).skeleton, "misconception-first", prompt);
  assert.equal(everydayShape("How does grief work after a funeral?"), "walk-with");
  assert.ok(new Set(["Why do cats purr?", "Why is the sky blue?", "How do planes fly?", "Why do we yawn?", "Why does ice float?", "How do magnets work?"].map(everydayShape)).size > 2);
});
