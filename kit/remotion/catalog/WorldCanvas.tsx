// A hardware-world canvas (kit/core/world3d.mjs): the same frame-pure three.js
// painter HyperFrames inlines, called with the absolute scene time in a layout
// effect, so the frame is drawn before it is captured. WebGL: listed in
// WEBGL_MODULES (kit/remotion/webgl.ts).
import React, {useLayoutEffect, useRef} from 'react';
import * as THREE from 'three';
// @ts-ignore plain ESM core module
import {paintWorld} from '@launchclip/core/world3d.mjs';

export const WorldCanvas: React.FC<{id: string; plan: unknown; t: number; style?: React.CSSProperties; attrs: Record<string, unknown>}> = ({id, plan, t, style, attrs}) => {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    if (ref.current) paintWorld(THREE, ref.current, plan, t);
  }, [plan, t]);
  return <canvas ref={ref} id={id} style={style} {...attrs} />;
};
