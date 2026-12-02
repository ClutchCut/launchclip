# Hardware explainer: one rack, every agent, and the new rules

A 27.5 s portrait short in the hardware-explainer style: one continuous 3D
world (`hardware-world`, [KIT_CONTRACTS.md](../../../docs/KIT_CONTRACTS.md),
"Catalogue I: hardware world") with selection-box captions at the top, a
corner watermark, a subscribe prompt and a host peeking in from the bottom
corner. Names, numbers and dates are made up.

![Frames every two seconds of the rendered video (Remotion)](render.sheet.jpg)

- **0–2.5 s:** a rack drops onto the grid and the hit rings out across the
  floor; a copper cable plugs into its top unit.
- **2.5–6 s:** four minis (one in the brand blue) land in a row; an amber
  power trunk runs in to a junction and splits into a branch per mini, light
  running along every branch.
- **6.5–9 s:** three blue lines plug into the rack, the light flowing out.
- **9–15.5 s:** a counter rolls to 5,000 requests a day; a glossy pricing
  window lights its "From April 1" row.
- **15.5–20.5 s:** a terminal sends a request and gets a red, glowing
  `403 unsigned request`.
- **20.8 s on:** the camera pushes in head-on to a cutaway of one mini: CPU,
  the signing chip (lit), network and memory, with data flowing between them.

Render it (narration is Kokoro, so no key is needed):

```bash
launchclip finish examples/story/hardware-explainer-9x16
```

The story names its profile (`"profile": "hardware-explainer"`), measured
from one public reference; selection by fit never picks it.
