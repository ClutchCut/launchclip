# rimlit-stick: traps, fixes and corrected beliefs

Newest first.

- Corrected belief: the plan's shots are not 12 s long. On these dark frames the transition classifier found none of the three hard cuts (3.4, 6.4, 9.6 s; street to street reads too alike) and called a cut into a freeze flash a dip, so `shot_seconds` read 12. motion.transitions is marked unreliable in look.json until the reading measures cuts on low-key frames.
- Fix: the cinematic grammar's default fade between scenes read as dips; the template sets hard cuts (motion.grammar.defaultTransition.cuts: cut).
- Fix: a scene param named `kind` is the story's own (the module kind); the set calls its choice `place`.
- Trap: at 360 px the slow drift reads as still frames on dark frames (mean change under 0.4 grey); keep the drift at 20 px/s or more at 1080.
- Fix: compare the renderers' fixture frames as PNG stills: on near-black gradients the two renderers' MP4 encodes differ by about 3 grey levels, which pulled SSIM to 0.96 with identical pictures.
