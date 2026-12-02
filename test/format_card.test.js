import assert from "node:assert/strict";
import test from "node:test";
import { namedEditingStyle } from "../src/editing_style.js";
import { formatSettings, namedFormat, promptCard, promptSettings } from "../src/format_card.js";

const COPIED = "Make a paper diorama video in the Case study format (format card: case-study-paper). Case study: one real example: what happened and why. Paper diorama: printed paper cut-outs on a moving camera. About: how solar panels work";

test("a copied format card pins its recipe's skeleton, profile, aspect and length, and hands the writer its hook instead of the tag", () => {
  const pinned = promptSettings(COPIED);
  assert.equal(pinned.card.id, "case-study-paper");
  assert.deepEqual(pinned.settings, { skeleton: "case-study", profile: "paper-diorama", aspect: "9:16", duration: 30 });
  assert.doesNotMatch(pinned.text, /format card/);
  assert.match(pinned.text, /Open on the thing itself, close up, say a strong claim, .+ About: how solar panels work$/);
  assert.equal(namedEditingStyle(pinned.text).id, "paper-diorama");
});

test("a format named as \"<name> format\" resolves by title or alias; a bare word does not", () => {
  assert.equal(namedFormat("a listicle in the countdown format about tea").id, "listicle");
  assert.equal(namedFormat("Myth vs fact format: sleep").id, "myth-vs-fact");
  assert.equal(namedFormat("an explainer about tides"), null);
  assert.deepEqual(promptSettings("in the Tier list format: phones").settings, { skeleton: "countdown" });
  assert.deepEqual(promptSettings("an explainer about tides").settings, {});
});

test("a format backed by a script format, not a skeleton, sets --format", () => {
  assert.deepEqual(formatSettings({ backed_by: ["explainer"] }), { format: "explainer" });
  assert.deepEqual(formatSettings({ backed_by: ["nope", "call-out-pas"] }), { skeleton: "call-out-pas" });
});

test("an unknown card is an error, not a silent default", () => {
  assert.equal(promptCard("no tag here"), null);
  assert.throws(() => promptCard("(format card: no-such-card) About: x"), /not in kit\/recipes/);
});
