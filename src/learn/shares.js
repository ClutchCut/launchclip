// Rule or habit (docs/LEARNED_STYLES_RFC.md §4.0), one threshold for every
// layer of a learned style: a rule holds in nearly all videos of a set, a
// habit in most; under that the videos disagree and nothing is kept.
export const RULE_SHARE = 0.9;
export const HABIT_SHARE = 0.6;

/** "rule", "habit" or null for `count` of `of` videos. */
export const ruleOrHabit = (count, of) => (of > 0 && count / of >= RULE_SHARE ? "rule" : of > 0 && count / of >= HABIT_SHARE ? "habit" : null);
