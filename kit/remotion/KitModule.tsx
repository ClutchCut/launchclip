// Remotion form of a kit module (kit/core/kit-modules.mjs; docs/KIT_CONTRACTS.md,
// "Kit modules"): the kit's runtime, the same text HyperFrames inlines,
// evaluated once, and its painter called at the scene time in a layout effect,
// so the canvas is drawn before the frame is captured.
import React, { useLayoutEffect, useMemo, useRef } from "react";
import { AbsoluteFill } from "remotion";
import { useSceneTime } from "./clock";
// @ts-ignore plain ESM core module
import { kitFrame, kitPainters } from "@launchclip/core/kit-modules.mjs";

export const KitModule: React.FC<{ model: any; runtime: string }> = ({ model, runtime }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  const painters = useMemo(() => kitPainters(runtime), [runtime]);
  const t = useSceneTime(model.start) - model.start;
  useLayoutEffect(() => {
    const ctx = ref.current?.getContext("2d") as (CanvasRenderingContext2D & { reset(): void }) | null | undefined;
    if (!ctx) return;
    ctx.reset();
    painters[model.module](ctx, kitFrame(model, painters, t));
  }, [painters, model, t]);
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <canvas ref={ref} id={`lc-kit-${model.id}`} width={model.canvas.width} height={model.canvas.height} style={{ position: "absolute", left: 0, top: 0, width: "100%", height: "100%" }} />
    </AbsoluteFill>
  );
};
