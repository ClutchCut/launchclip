// A worker for the CPU finish (src/finish_cpu.js): grains one frame, hands it back.
import { parentPort } from "node:worker_threads";
import { grainFrame } from "./finish_cpu.js";

parentPort.on("message", ({ id, buffer, width, height, frame, params, rects, feather }) => {
  grainFrame(new Uint8Array(buffer), width, height, frame, params, rects, feather);
  parentPort.postMessage({ id, buffer }, [buffer]);
});
