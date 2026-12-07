// Rule or habit (docs/LEARNED_STYLES_RFC.md §4.0), one threshold for every
// layer of a learned style: a rule holds in nearly all videos of a set, a
// habit in most; under that the videos disagree and nothing is kept.
export const RULE_SHARE = 0.9;
export const HABIT_SHARE = 0.6;

/** "rule", "habit" or null for `count` of `of` videos. */
export const ruleOrHabit = (count, of) => (of > 0 && count / of >= RULE_SHARE ? "rule" : of > 0 && count / of >= HABIT_SHARE ? "habit" : null);

/** Does measure `id` rest on an unreliable one (itself, or one it is named under: motion.cuts.x under motion.cuts)? Such a measure never becomes a rule or a habit. */
export const restsOn = (unreliable, id) => [...unreliable].some((measure) => id === measure || id.startsWith(`${measure}.`));
