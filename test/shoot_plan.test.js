import assert from "node:assert/strict";
import test from "node:test";
import { SHOOT_PLAN_SCHEMA, checkPlan, coverageError, numberWord, sheetMarkdown, shootSheet, slateLine, validatePlan } from "../src/shoot/plan.js";
import { samplePlan, scene } from "./helpers/shoot.js";


test("a plan whose scenes say the script word for word passes, and seconds follow from the words", () => {
  const { plan, errors } = validatePlan(samplePlan());
  assert.deepEqual(errors, []);
  assert.equal(plan.videos[0].scenes[1].seconds, 4);
  assert.equal(plan.videos[0].scenes[1].broll[0].id, "b1");

  // B-roll is numbered through a video, so two scenes' requests never share an id.
  const two = samplePlan();
  two.videos[0].scenes[2].broll = [{ what: "Hands on the scales", why: "the habit", under: "Weigh the hay", source: "film" }];
  assert.deepEqual(validatePlan(two).plan.videos[0].scenes.flatMap((scene) => (scene.broll ?? []).map((request) => request.id)), ["b1", "b2"]);
  two.videos[0].scenes[2].broll[0].id = "b1";
  assert.match(validatePlan(two).errors.join("\n"), /video feed scene s3 b-roll b1: the id is used twice in this video/);
  assert.equal(plan.videos[1].scenes, undefined);
});

test("a plan that drops, changes or adds words is rejected and says where", () => {
  const changed = samplePlan();
  changed.videos[0].scenes[1].lines = "Here is what the scales showed us after ninety days.";
  changed.videos[0].scenes[1].broll = [];
  assert.throws(() => checkPlan(changed), /video feed: the scenes do not say the script word for word: at word 11 the script says "… told us after ninety days weigh …" and scene s2 says "… showed us/);

  const short = samplePlan();
  short.videos[2].scenes.pop();
  assert.match(validatePlan(short).errors.join("\n"), /video gate: .*the script goes on after the last scene: "… fit it on the hinge side …"/);

  const long = samplePlan();
  long.videos[2].scenes.push(scene("s3", "yard", "Follow for more."));
  assert.match(validatePlan(long).errors.join("\n"), /scene s3 says words the script does not have: "… follow for more"/);

  assert.equal(coverageError("Don’t guess — weigh it!", [{ id: "a", lines: "Dont guess." }, { id: "b", lines: "Weigh it" }]), null);
});

test("every other mistake in a plan is named in one pass", () => {
  const plan = samplePlan();
  plan.videos[0].scenes[0].setup = "studio";
  plan.videos[0].scenes[0].shot = "selfie";
  plan.videos[0].scenes[1].broll[0].under = "the bathroom scales";
  plan.videos[0].scenes[2].seconds = 1;
  plan.videos[1].scenes = [scene("s1", "desk", "A vet bill has four parts, and only one of them is the vet.")];
  plan.videos[2].format = "long-form";
  plan.videos.push({ ...plan.videos[2], format: "story" });
  delete plan.setups[1].audio;
  const text = validatePlan(plan).errors.join("\n");
  for (const expected of [/scene s1: setup "studio" is not one of the plan's setups \(desk, yard\)/, /shot must be one of wide, medium, medium-close, close/, /under "the bathroom scales" is not said in this scene's lines/, /6 words do not fit in 1 s; give it 3 s/, /a faceless video is not filmed/, /format must be one of short-form/, /video gate: the id is used twice/, /setup yard: audio is missing/]) assert.match(text, expected);
  assert.deepEqual(validatePlan(null).errors, ["the plan is not a JSON object"]);
  assert.match(validatePlan({ schema: SHOOT_PLAN_SCHEMA, videos: [{ id: "a", title: "A", kind: "filmed", format: "story", script: "Hi there.", scenes: [scene("s1", "x", "Hi there.")] }] }).errors.join("\n"), /setups is empty/);
});

test("the shot list films everything in one place together and keeps each scene's own number", () => {
  const sheet = shootSheet(checkPlan(samplePlan()));
  assert.deepEqual(sheet.setups.map((setup) => [setup.id, setup.items.map((item) => item.slate)]), [
    ["desk", ["video one, scene one", "video one, scene three"]],
    ["yard", ["video one, scene two", "video three, scene one", "video three, scene two"]]
  ]);
  assert.deepEqual(sheet.videos.map((video) => [video.n, video.kind, video.scenes]), [[1, "filmed", 3], [2, "faceless", 0], [3, "filmed", 2]]);
  assert.equal(sheet.broll[0].slate, "video one, b-roll one");
  // 2+4+2 + 4+4 = 16 s of speaking ×3, two setups ×5 min, one B-roll shot ×1 min.
  assert.deepEqual(sheet.estimate, { scenes: 5, speaking_seconds: 16, broll_to_film: 1, minutes: 12 });
  const markdown = sheetMarkdown(sheet);
  assert.match(markdown, /2 to film, 5 scenes in 2 setups, about 12 minutes \(16 s of speaking\)\. 1 faceless, nothing to film\./);
  assert.ok(markdown.indexOf("Setup 2: Yard gate") < markdown.indexOf('"video three, scene one"'));
  assert.match(markdown, /## B-roll to film\n\n- "video one, b-roll one" · Hay net on the hanging scales/);
  assert.equal(numberWord(21), "twenty-one");
  assert.equal(slateLine(12, 40), "video twelve, scene forty");
});

test("a filmed video may be captured as screen + camera, its scenes saying what is on the screen", () => {
  const plan = samplePlan();
  plan.videos[0].style = "screen-camera";
  plan.videos[0].scenes[0].shows = "The calculator: type 500 kg";
  const checked = validatePlan(plan);
  assert.deepEqual(checked.errors, []);
  assert.equal(checked.plan.videos[0].style, "screen-camera");
  assert.equal(checked.plan.videos[0].scenes[0].shows, "The calculator: type 500 kg");
  assert.match(sheetMarkdown(shootSheet(checked.plan)), /On screen: The calculator: type 500 kg\n\n> Most people overfeed in winter\./);
  plan.videos[0].style = "motion-graphics";
  plan.videos[1].style = "screen-camera";
  plan.videos[0].scenes[1].shows = "";
  const errors = validatePlan(plan).errors.join("\n");
  assert.match(errors, /video feed: style must be screen-camera/);
  assert.match(errors, /video numbers: style must be screen-camera, on a filmed video/);
  assert.match(errors, /video feed scene s2: shows is what is on the screen/);
});

test("a scene of a Screen + camera video may be said to camera, and only there", () => {
  const plan = samplePlan();
  plan.videos[0].style = "screen-camera";
  plan.videos[0].scenes[0].to_camera = true;
  const checked = validatePlan(plan);
  assert.deepEqual(checked.errors, []);
  assert.equal(checked.plan.videos[0].scenes[0].to_camera, true);
  assert.equal(checked.plan.videos[0].scenes[1].to_camera, undefined);
  plan.videos.find((video) => video.id === "gate").scenes[0].to_camera = true;
  plan.videos[0].scenes[1].to_camera = "yes";
  const errors = validatePlan(plan).errors.join("\n");
  assert.match(errors, /video gate scene s1: to_camera is true, on a scene of a Screen \+ camera video/);
  assert.match(errors, /video feed scene s2: to_camera is true/);
});
