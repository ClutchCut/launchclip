// A hardware-world canvas (kit/core/world3d.mjs): the same frame-pure three.js
// painter HyperFrames inlines, called with the absolute scene time in a layout
// effect, so the frame is drawn before it is captured. WebGL: listed in
// WEBGL_MODULES (kit/remotion/webgl.ts).
import React, {useLayoutEffect, useRef} from 'react';
import {continueRender, delayRender} from 'remotion';
import * as THREE from 'three';
import {fontsLoaded} from '../fonts';
// @ts-ignore plain ESM core module
import {paintWorld} from '@launchclip/core/world3d.mjs';

export const WorldCanvas: React.FC<{id: string; plan: unknown; t: number; style?: React.CSSProperties; attrs: Record<string, unknown>}> = ({id, plan, t, style, attrs}) => {
  const ref = useRef<HTMLCanvasElement>(null), lettered = useRef(false);
  useLayoutEffect(() => {
    const paint = () => { if (ref.current) paintWorld(THREE, ref.current, plan, t); };
    if (lettered.current) { paint(); return; }
    // The world draws its lettering once, as it is built: that waits for the fonts.
    let current = true;
    const handle = delayRender('Fonts for the hardware world');
    fontsLoaded().then(() => { if (current) { lettered.current = true; paint(); } }).finally(() => continueRender(handle));
    return () => { current = false; };
  }, [plan, t]);
  return <canvas ref={ref} id={id} style={style} {...attrs} />;
};
