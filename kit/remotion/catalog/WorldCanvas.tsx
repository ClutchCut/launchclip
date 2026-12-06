// A 3D world canvas (hardware-world, toon-world: kit/core/world3d.mjs): the same frame-pure three.js
// painter HyperFrames inlines, called with the absolute scene time in a layout
// effect, so the frame is drawn before it is captured. WebGL: listed in
// WEBGL_MODULES (kit/remotion/webgl.ts).
import React, {useLayoutEffect, useRef, useState} from 'react';
import {continueRender, delayRender} from 'remotion';
import * as THREE from 'three';
// @ts-ignore plain ESM core module
import {paintWorld} from '@launchclip/core/world3d.mjs';
import {fontsLoaded} from '../fonts';

export const WorldCanvas: React.FC<{id: string; plan: unknown; t: number; style?: React.CSSProperties; attrs: Record<string, unknown>}> = ({id, plan, t, style, attrs}) => {
  const ref = useRef<HTMLCanvasElement>(null);
  // Words in the world are drawn into textures once, so the first paint waits for the fonts.
  const [ready, setReady] = useState(false);
  useLayoutEffect(() => {
    const handle = delayRender('Loading the fonts of a hardware world');
    fontsLoaded().then(() => { setReady(true); continueRender(handle); });
    return () => continueRender(handle);
  }, []);
  useLayoutEffect(() => {
    if (ready && ref.current) paintWorld(THREE, ref.current, plan, t);
  }, [plan, t, ready]);
  return <canvas ref={ref} id={id} style={style} {...attrs} />;
};
