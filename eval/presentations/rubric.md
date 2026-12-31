# Presentation benchmark: what good looks like

This is an offline, reproducible **renderer and creative-direction reference suite**, not a leaderboard or proof of autonomous model quality. The 20 briefs are fictional or educational; their numbers are supplied examples, not real-world claims. The reference plans were individually authored by an assistant using the current plan schema. No paid service, model API, external template, or image-generation service is used by the runner.

## Run and judge

```sh
npm run eval:presentation                         # print the twenty briefs
npm run eval:presentation -- --run --out runs/presentations/reference
npm run eval:presentation -- --run --only board-decision,fractions-class --out runs/presentations/subset
npm run eval:presentation -- --run --plans-dir /path/to/other-plans --label "model and version, settings, date" --out runs/presentations/variant
npm run eval:presentation -- --review runs/presentations/variant/review.json
```

Install the usual LaunchClip dependencies and Chromium first. The runner calls real `launchclip make --format presentation --slide-plan` once per brief. An external plan directory must contain an independently authored JSON plan named <brief-id>.json for each selected case. Supply the same assets, exact content, audience and brief to each author. Use a fresh output directory for each attempt. The report measures successful checked exports, slide count, expected visible text probes, and 1920×1080 PNG output; it preserves input plans, receipts, logs, PDF, HTML, contact sheets, and a SHA for reproduction. Text probes deliberately ignore speaker notes, hidden canvas titles and image alt text. They do not establish semantic correctness, visual legibility, chart accuracy or artistic quality.

For real model evaluation, freeze a specific model/version and configuration, give it the same brief and assets without exposing the hand-authored answer plans, and preserve the first attempt and any corrected attempts separately. If using external services, obtain export permission and comparable output; don't count a template preview as a response to the brief. Record generation time, manual interventions and unavailable cases. Randomise anonymised deck order; use at least two independent reviewers, with disagreements adjudicated after their initial scores. Read every contact sheet, inspect dense/detail slides full size, and present at actual zoom. Compare per-brief paired scores and critical failures, not just a global mean. No score if evidence is absent.

## Competitive review v2: what would the audience actually want?

**Do not publish a single combined quality score.** Attractive artwork and
visual communication, accuracy, export completion, editability, and production
effort are different outcomes. A polished but scientifically wrong slide can
win the visual preference comparison and fail the factual audit. A correct
but bland deck can pass the factual audit while losing on desirability.

The first three matched Gamma comparisons exposed this problem: the prior
reviewers awarded higher overall rubric scores to the local work, but a human
reviewer consistently preferred Gamma's imagery, especially the illustrated
tides lesson. Two local decks also lacked checked exports. This is a
calibration failure, not evidence that either product is generally better.
Keep those comparisons as qualitative examples, not a leaderboard.

### Protocol

1. Hold out fresh, audience-specific prompts and exact facts; avoid replaying
   the authored fixtures as a generation benchmark. Include child education,
   teen/adult education, investor, dense operations, technical, family,
   nonprofit, brand/editorial, and presentations with supplied brand kits.
   Specify the audience, occasion, required slides, information and any
   supplied assets. Keep identical instructions and assets across systems.
2. Compare each product in its normal supported workflow, including its
   intended image-generation capability when authorised. Record model/version,
   settings, image sources and budget, elapsed time, manual interventions,
   cost/credits, and failures. Run image-enabled and no-generation tests as
   distinct configurations. Freeze first attempts and final repaired outcomes
   separately; do not cherry-pick the best result or count retries as first-pass.
3. Render the actual exported artifacts from all systems to 1920×1080 PNGs.
   If an export failed, its diagnostic render is useful for design critique but
   is **not** a matched competitive export. Do not replace an unavailable deck
   with a hand-picked template. Do not erase or cover provider watermarks;
   flag reviewers who can identify authorship. The packet omits system
   identity and source plans, but cannot guarantee that recognisable visual
   cues are hidden. Missing cases count toward export reliability.
4. Use distinct independent reviewers, ideally people who represent the
   stated audience or understand it, plus vision-model reviewers from
   different families. Show the brief and rendered pixels, not code,
   author reasoning, product names, technical checks, or other ballots.
   Counterbalance left/right placement and record ties/abstentions.
   Report human and AI results separately; AI-only results are exploratory.
   Do not claim general superiority from a handful of cases.
5. Ask people which deck they actually want to present before factual review.
   For educational material, use a separate comprehension task (e.g. explain
   why the two bulges are opposite each other), and for business material,
   test identifying the major risk and decision. Use independent truth
   checklists and specific slide evidence, not text density or model confidence.
6. Report per-audience **visual preference** (matched export, identity not
   visible, balanced votes; diagnostic/identified observations separately),
   fact audit (including visual misinformation), first-pass/final export
   completion, editing task success and effort/cost. No weighted headline score.
   Report sample sizes, disagreements, unavailable comparisons and separately
   measured production effort. Reserve winner claims for a larger held-out
   sample and audience-appropriate human validation.

### Visual preference, forced-choice with a tie/abstain option

| Question | What to judge |
|---|---|
| Would you present it? | Which feels more polished, purposeful and compelling for the *specified* audience? The primary visual preference. |
| Imagery and illustration | Bespoke art, believable photography, useful charts/diagrams, intentional absence of visuals on dense or quiet slides, consistency of medium; not merely image count. |
| Palette and brand | Harmonious colours, coherent roles, intentional light/dark rhythm, on-brand treatment. |
| Typography | Appropriate character, hierarchy, legibility, rhythm and restraint. |
| Composition | Focus, negative space, alignment, hierarchy, scale and variation across the full deck. |
| Audience fit | Emotional impact, freshness, and whether the audience would engage. |

Do not penalise a deck visually for factual or export failures; those are
separate tracks and a failed export can't claim a matched-export win. Don't
automatically prefer more pictures, more text, more saturated colours or
more elaborate native geometry. A precise briefing table and a playful
children's explainer deserve different visual languages.

### Run the comparison

The new comparison command accepts PNG renders from *any* tool; it does not
require the systems' native plans and it never calls a provider.

```sh
npm run eval:presentation:compare -- --prepare matched-first.json --out runs/pair-first --reviewers 4
# Distribute reviewer-01/, reviewer-02/, etc. separately; withhold PRIVATE-key.json.
# Return the completed ballot.json files without sharing other reviewers' votes.
npm run eval:presentation:compare -- --score runs/pair-first/PRIVATE-key.json \
  --ballots ballots/one.json --ballots ballots/two.json --audit completed-fact-audit.json
```

Use an even reviewer count for counterbalancing. A manifest is a JSON object:

```json
{
  "stage": "first",
  "systems": ["Product X (version)", "Product Y (version)"],
  "cases": [{
    "id": "tides",
    "brief": "Explain tides in five slides for Year 6.",
    "audience": "Year 6 students",
    "expectedSlides": 5,
    "factChecks": ["Opposite tidal bulges", "Local tide patterns vary"],
    "submissions": [
      {"system": "Product X (version)", "status": "export", "settings": "version and configured budget", "imageMode": "generated", "interventions": 0, "images": ["x/1.png", "x/2.png", "x/3.png", "x/4.png", "x/5.png"]},
      {"system": "Product Y (version)", "status": "diagnostic", "settings": "version and configured budget", "imageMode": "native only", "interventions": 0, "images": ["y/1.png", "y/2.png", "y/3.png", "y/4.png", "y/5.png"]}
    ]
  }]
}
```

Paths are relative to the manifest; `status: "missing"` uses an empty images
array. Export means the actual exported deck rasterised at the agreed
resolution, not an HTML diagnostic screenshot. Use `stage: "final"` and
record interventions for the corrected deck. Attach elapsed time, costs,
model details and assets to the run record. The key stores each source
image's SHA-256 and the private order of the decks. The visible packet
contains only the brief and rendered images. Complete the separate
`fact-audit-template.json` with pass/fail/not-assessable and slide evidence
for each factual checklist item, unsupported claims, and visually misleading
diagrams/charts. Never give missing output an inferred pass. Unblinded or
diagnostic votes are descriptive only; at least two independent, oppositely
positioned reviews in the same reviewer-kind cohort are needed for a
blinded competitive preference. Reports separate human and AI cohorts and
show each dimension and votes, never a summed score.

Research anchors:
- [SlidesGen-Bench](https://aclanthology.org/2026.emnlp-main.1482/) separates
  content, aesthetics and editability using rendered output and human preference.
- [PresentBench](https://presentbench.github.io/) uses case-specific factual
  and instruction checklists rather than one generic rubric.
- [Judging the Judges](https://arxiv.org/abs/2406.07791) documents position
  bias in pairwise LLM evaluation; counterbalancing is essential.
- [Gamma's design factory](https://research.gamma.app/2026/12/template-factory)
  uses rendered criticism and human taste as a design development signal.
- [Multimedia learning](https://www.cambridge.org/core/books/abs/cambridge-handbook-of-multimedia-learning/principles-for-reducing-extraneous-processing-in-multimedia-learning/F29A19FCD34C542806F736E0661C05F5):
  illustrations should explain the material with relevant, integrated cues.

## Reference-suite diagnostic ratings (1 to 5, 2 and 4 are intermediate)

| Dimension | 1: fails | 3: competent | 5: exceptional |
|---|---|---|---|
| Narrative | List of disconnected topics or misses purpose | Logical progression, useful headline and close | Audience-specific tension, proof and payoff; every beat earns its place |
| Content fidelity | Missing/changed required information or invented evidence | Required facts retained and uncertainty disclosed | Precise, complete and concise, with context and distinctions preserved |
| Art direction | Stock decoration, inconsistent or wrong tone | Intentional coherent palette/type/asset selection | Recognisable visual world; imagery, typography and material choices feel specific to the subject |
| Layout rhythm | Repetitive template, crowding or arbitrary emptiness | Clear composition with appropriate variation | Memorable sequencing, focal hierarchy, contrast in scale/density and coherent transitions |
| Readability | Text clipped, tiny, low-contrast or lost in imagery | Screen-readable and aligned; only minor issues | Effortless scan at meeting distance; information-rich slides remain legible |
| Visual meaning | Misleading charts, unrelated art or fake proof | Visuals support and accurately represent the message | Images, diagrams and data materially improve understanding; labels, units and scale explain themselves |

Record slide-specific observations under `evidence` and any `criticalFailures` in the generated review template. A visible text cutoff, incorrect arithmetic, misleading data geometry, false product evidence, missing accessibility meaning or uncorrected factual error is a critical failure even with otherwise high scores; a beautiful but false or unreadable deck is not ready for use. A self-review is useful for iteration but never an independent competitive rating. Report dimensions separately beside their coverage; uncovered dimensions remain null. Never sum these ratings into a competitive winner or convert export success to a quality score.

## Initial actual offline run

At the merged #1048 base, the first authored fixture pass exported 18/20 decks (63 slides). Investor slides 1 and 4 and brand slide 2 were rejected by the overflow check. Following visual review and fixture corrections, the second real CLI run exported **20/20 decks, 70/70 1080p slides, all 20 slide-count and text-probe checks passed**, with HTML, PDF, PNG and contact sheets. This is a two-pass author-led baseline, not an autonomous first-pass success rate. The author inspected all contact sheets across the two passes and changed the following concrete issues; remaining opportunities are recorded, not concealed. No new headless model call was made after changing its direction prompt.

| Brief | Observation and opportunity |
|---|---|
| Board decision | Replaced duplicate table with two dominant metrics and staged checkpoint timeline; decision on funding is visible. |
| Investor pitch | Shorter display copy resolved cover/ask overflow; restrained circular motif establishes identity; generic problem/evidence panels still need a bespoke product concept. |
| Incident review | Event positions now encode elapsed time; observation separated from unconfirmed cause. Close could use a more specific ownership diagram. |
| Architecture tradeoffs | Options, decision and reversal keep engineering purpose clear; greater visual differentiation of system boundaries would improve scanning. |
| Research results | Replaced potentially misleading max-relative bars with a labelled 0–40 scale. Observational limitation stays explicit. |
| Product walkthrough | Actual local dashboard reference is clearly captioned; it does NOT show the requested event stream. A genuine supplied capture of that step would be needed for a fully faithful walkthrough. |
| Fractions | Equal-sized contiguous wholes and thin dividing lines now convey exact shaded area instead of gapped bars. |
| Museum exhibit | Subject-specific editorial palette and layout; a genuine artefact photograph would add much more than geometric decoration. |
| Safety induction | Large sequential steps and explicit instruction replace ambiguous iconography. This is not a substitute for local site induction. |
| Community proposal | Deliberate proposal-and-decision sequence; a genuine site photograph or map would add context if supplied. |
| Family vision | Warm noncorporate mood; a supplied family picture would make it feel more personal. |
| Wedding program | Strong ceremonial typographic tone; ensure accent text remains readable when projected. |
| Club membership | Energetic membership announcement; activity/action imagery would strengthen it with real club assets. |
| Finance table | Larger custom table and separately staged variance make figures readable; interpretation avoids assuming savings are permanent. |
| Brand launch | Fixed headline overflow; recurring diamond motif and limited palette make a coherent identity, but stronger product photography could elevate the launch. |
| Water fieldwork | Native chart and data table are retained; a simple cover motif and explicit single-sample limitation make the lesson specific. |
| Accessible design | Low-contrast demonstration is externally labelled, not relied on for meaning; focus order and text alternatives remain separate from contrast. |
| Cooking workshop | Steps sequencing fits practical instruction; real step-by-step imagery could improve teaching. |
| Nonprofit report | Removed repeated unlabelled counts; activity numbers are explicitly not proof of longer-term impact. |
| Creative offsite | Deliberate mood and a supplied ridge photo provide a visual anchor; agenda needs to remain legible at meeting distance. |

## Public reference review (not matched briefs)

These publicly visible visual examples were viewed as art-direction references, not downloaded into the fixtures or copied into the design. Their strengths are instructive, but it would be misleading to claim that LaunchClip beats or loses to either tool on these briefs.

- [Gamma's Series A SaaS pitch example](https://gamma.app/products/presentations/pitch-decks), [public rendered preview](https://images.ctfassets.net/30c0u70rkzek/T74ZPTuyviWW749LVnnGs/de04b513ce0b73d4a2770f3b3836ec00/Pitch_Deck_Series_A_funding_round_for_SaaS_startup_-_New_Subproduct_Pages.png): dark abstract imagery anchors a three-metric panel; large figures are immediately distinct from supporting labels. Even this reference has relatively small detail text at thumbnail scale. The LaunchClip investor reference has stronger simplicity on its ask but its metric panels are comparatively sparse and generic. The target is purposeful imagery and grounded proof, not another set of cards.
- [Slidesgo's Editorial Design Portfolio](https://slidesgo.com/theme/editorial-design-portfolio), [cover](https://media.slidesgo.com/storage/102272/conversions/0-editorial-design-portfolio-thumb.jpg), [quote](https://media.slidesgo.com/storage/102276/conversions/4-editorial-design-portfolio-thumb.jpg), [section](https://media.slidesgo.com/storage/102282/conversions/10-editorial-design-portfolio-thumb.jpg): layered photographic/typographic compositions, an asymmetric quote/image and section numbering create a distinctive editorial sequence. LaunchClip's museum and brand references establish a palette but remain less asset-rich and composed; author a visual system that varies density and placement rather than borrowing a template.
- [Slidesgo minimalist-business cover](https://media.slidesgo.com/storage/26900325/conversions/0-minimalist-business-basic-template-thumb.jpg): a single yellow disc and dominant type make one intentionally simple visual idea, demonstrating that restraint can outperform ornamental detail. LaunchClip's decision and safety slides similarly benefit from large focal elements rather than tiny isolated cards.
- [Gamma's public template factory methodology](https://research.gamma.app/2026/12/template-factory) additionally describes multiple critic stages, rendered checks and human taste evaluation. That methodology is compatible with the independent visual review proposed above; it does not establish our relative quality.

Our practical next improvement is asset storytelling plus denser, carefully aligned compositions; on non-dense slides, make the figure, image or diagram large enough to justify the empty space. The authored reference baseline is useful but not world-class proof. Run independent same-brief generation and blind reviews before claiming competitive superiority.
