// Catalogue C Remotion components (footage-led), keyed by module id
// (docs/KIT_CONTRACTS.md, "Footage-led lane").
import type React from 'react';
import {BarWord, CinemaBars, ComicBurst, ComicCaption, ComicPanels, CornerNotes, DollyZoom, EdgeType, EmphasisCaption, FootageCallout, Frame, LowerThird, Masthead, PunchIn, ZoomThrough} from './CatalogC';

export const COMPONENTS: Record<string, React.FC<{model: any}>> = {
  'punch-in': PunchIn,
  'zoom-through': ZoomThrough,
  'footage-callout': FootageCallout,
  'lower-third': LowerThird,
  'emphasis-caption': EmphasisCaption,
  'masthead': Masthead,
  'dolly-zoom': DollyZoom,
  'cinema-bars': CinemaBars,
  'frame': Frame,
  'comic-panels': ComicPanels,
  'comic-burst': ComicBurst,
  'comic-caption': ComicCaption,
  'corner-notes': CornerNotes,
  'edge-type': EdgeType,
  'bar-word': BarWord,
};
