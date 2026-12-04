## A generated presenter (yap and UGC videos)

Use this when the user wants a person talking to camera (a "yap", UGC or
talking-head video) and nobody will film it. LaunchClip makes the takes on
fal.ai (`presenter make`, needs `FAL_KEY`), or you make them with your own
video tool and hand them in. Guide: `docs/guide/presenter.md`.

1. **A persona first.** `launchclip presenter persona init <dir>/persona.json`,
   then fill it in with the user: the reference image, `identity_rights`
   (`owned`, `licensed` or `consented`; ask, never assume), a description,
   the voice, the set (`launchclip presenter sets`) and the wardrobe.
   `presenter persona check` must pass. Never use a public figure or a real
   person's face without their written consent.
2. **Write the script as the person talking to a friend**: a 6–12 word
   hook, short sentences, no ad words. A generated presenter introduces,
   explains and demos; it never says it used or bought the product, gives
   personal results, claims to be a customer, reviewer or professional, or
   says "honest review" or "not sponsored". `presenter plan` refuses those.
3. **Plan, then ask before spending.** `launchclip presenter plan <ws>
   --script <file> --persona <file> --json` gives the takes and prompts.
   Tell the user how many takes, which model, and the cost if known, and
   wait for a yes. What they agree to is `--budget`.
4. **Make it.** With a fal key: `launchclip presenter make <ws> --script …
   --persona … --model <fal endpoint> --budget <n>usd --align` (lipsync by
   default; `--route native` for a model that speaks the script). Pass
   `--judge <provider:model>` when a vision model is available. With your
   own tool: for lipsync run `launchclip presenter voice <ws>` first, make
   each take from `presenter/prompts.md` and `presenter/audio/<take>.wav`,
   hand each in with
   `launchclip presenter record <ws> --take t1 --file … --made-with …
   --licence …`, then `launchclip presenter join <ws>`.
5. **Edit and label.** The recording goes through `align` and
   `motion-render` like a filmed take. Tell the user to switch on the
   platform's AI label when they upload (`PRESENTER.json` `disclosure`).
