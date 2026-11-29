import { SHOOT_PLAN_SCHEMA } from "../../src/shoot/plan.js";

export const scene = (id, setup, lines, more = {}) => ({ id, setup, lines, cue: "Plain, to the lens", framing: "Centre, eyes on the upper third", shot: "medium-close", ...more });

export function samplePlan() {
  return {
    schema: SHOOT_PLAN_SCHEMA, title: "Stable week",
    setups: [
      { id: "desk", where: "Desk by the window", lighting: "Window light from the left", camera: "Phone on a tripod at eye level, upright", audio: "Clip-on microphone" },
      { id: "yard", where: "Yard gate", lighting: "Open shade", camera: "Handheld, chest height", audio: "Clip-on microphone with the wind cover" }
    ],
    videos: [
      { id: "feed", title: "Three feeding mistakes", kind: "filmed", format: "short-form", hook: "Most people overfeed in winter.",
        script: "Most people overfeed in winter. Here is what the scales told us after ninety days. Weigh the hay, don't guess it.",
        scenes: [
          scene("s1", "desk", "Most people overfeed in winter."),
          scene("s2", "yard", "Here is what the scales told us after ninety days.", { broll: [{ what: "Hay net on the hanging scales", why: "the number is the proof", under: "the scales told us", source: "film" }] }),
          scene("s3", "desk", "Weigh the hay, don't guess it.")
        ] },
      { id: "numbers", title: "What a vet bill hides", kind: "faceless", format: "data-explainer", script: "A vet bill has four parts, and only one of them is the vet." },
      { id: "gate", title: "The gate latch trick", kind: "filmed", format: "short-form",
        script: "This latch cost four dollars and it has saved us twice. Fit it on the hinge side, not the latch side.",
        scenes: [scene("s1", "yard", "This latch cost four dollars and it has saved us twice."), scene("s2", "yard", "Fit it on the hinge side, not the latch side.")] }
    ]
  };
}

/** [{text, start, end}] for a sentence, a word every `step` seconds from `from`. */
export const words = (text, from = 0, step = 0.4) => text.split(/\s+/).filter(Boolean).map((word, index) => ({ text: word, start: from + index * step, end: from + index * step + 0.3 }));
