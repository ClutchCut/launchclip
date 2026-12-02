// Remotion component for catalogue D's reaction-clip.
//
// Frame-pure: reads only useCurrentFrame()/fps and the model. The element
// trees and op list are the ones the HyperFrames emitter serialises
// (kit/core/catalog-d.mjs reactionClipView / reactionClipTimeline). Each
// stretch of the clip is a Sequence holding an <OffthreadVideo> trimmed to
// the stretch's source time, at its playback rate (a pause plays at 0.1×, as
// HyperFrames' data-playback-rate does), with the clip's sound only while it
// plays. Drawn shadow, videos, overlay, as HyperFrames stacks them.
import React, {useMemo} from 'react';
import {AbsoluteFill, OffthreadVideo, Sequence, useCurrentFrame, useVideoConfig} from 'remotion';
import {assetUrl} from '../media';
// @ts-ignore plain ESM core module
import {reactionClipTimeline, reactionClipView} from '@launchclip/core/catalog-d.mjs';
// @ts-ignore plain ESM core module
import {frameState, propsToStyle} from '@launchclip/core/catalog-b-view.mjs';

type ViewNode = {tag: string; id?: string; style?: Record<string, unknown>; attrs?: Record<string, unknown>; children?: Array<ViewNode | string>};
type FrameProps = Record<string, number | string>;

function styleOf(node: ViewNode, state: Map<string, FrameProps>): React.CSSProperties {
  const props = node.id ? state.get(node.id) : undefined;
  return (props ? {...(node.style ?? {}), ...propsToStyle(props)} : node.style ?? {}) as React.CSSProperties;
}

function renderNode(node: ViewNode | string, state: Map<string, FrameProps>, key: string | number): React.ReactNode {
  if (typeof node === 'string') return node;
  return React.createElement(node.tag, {key, id: node.id, style: styleOf(node, state)}, ...(node.children ?? []).map((child, index) => renderNode(child, state, index)));
}

export const ReactionClip: React.FC<{model: any}> = ({model}) => {
  if (model.module !== 'reaction-clip') throw new Error(`reaction-clip component got a ${model.module} model`);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const t = model.start + frame / fps;
  const view = useMemo(() => reactionClipView(model) as {base: ViewNode; videos: ViewNode[]; overlay: ViewNode}, [model]);
  const ops = useMemo(() => reactionClipTimeline(model), [model]);
  const state = frameState(ops, t) as Map<string, FrameProps>;
  const c = model.content;
  return (
    <AbsoluteFill style={{pointerEvents: 'none'}}>
      {renderNode(view.base, state, 'base')}
      {view.videos.map((node, i) => {
        const stretch = c.stretches[i];
        const from = Math.round((stretch.start - model.start) * fps);
        const frames = Math.max(1, Math.round((stretch.end - model.start) * fps) - from);
        const playing = stretch.kind === 'play' && c.volume > 0;
        return (
          <Sequence key={`v${i}`} from={from} durationInFrames={frames} layout="none">
            <OffthreadVideo id={node.id} src={assetUrl(c.media.src)} muted={!playing} volume={playing ? c.volume : 0} playbackRate={stretch.rate}
              trimBefore={Math.round(stretch.sourceStart * fps)} style={styleOf(node, state)} />
          </Sequence>
        );
      })}
      {renderNode(view.overlay, state, 'overlay')}
    </AbsoluteFill>
  );
};
