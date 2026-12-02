// Font files imported through the Remotion bundler (kit/remotion/fonts.ts):
// the default export is the file's URL inside the bundle.
declare module "*.woff2" {
  const src: string;
  export default src;
}

// three.js is handed whole to the untyped painter (kit/core/world3d.mjs), so
// its types would buy nothing; this keeps @types/three out of the install.
declare module "three";
