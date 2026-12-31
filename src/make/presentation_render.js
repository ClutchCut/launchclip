import { mkdir, mkdtemp, rm, writeFile, rename } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { runCommand } from "../renderers/command.js";
import { recorderAvailability } from "../demo/record.js";

export async function exportPresentation(project, plan, { withVideo, env } = {}) {
  const { chromium, executablePath, ffmpeg, reasons } = await recorderAvailability({ env });
  if (!chromium || !executablePath || (withVideo && !ffmpeg)) throw new Error(`presentation export needs Chromium and Playwright${withVideo ? " and ffmpeg" : ""}: ${reasons.join("; ")}. The HTML preview is saved; use --plan-only to edit it.`);
  const scratch = await mkdtemp(path.join(project, ".presentation-"));
  const files = { pdf: "presentation.pdf", stills: [] };
  try {
    const browser = await chromium.launch({ executablePath, headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
      await page.goto(pathToFileURL(path.join(project, "presentation.html")).href);
      await page.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.images].map(image => image.decode())); });
      const overflow = await page.locator(".slide").evaluateAll(slides => slides.flatMap((slide, index) => {
        const within = slide.getBoundingClientRect();
        const clipped = [...slide.querySelectorAll("header, main, footer, h1, h2, li, td, th, article, .bar, .picture, .slide-copy")].some(el => {
          const box = el.getBoundingClientRect();
          return box.width > 0 && (box.top < within.top - 1 || box.left < within.left - 1 || box.bottom > within.bottom + 1 || box.right > within.right + 1);
        });
        const header = slide.querySelector("header");
        const main = slide.querySelector("main");
        const footer = slide.querySelector("footer");
        const overlap = main.getBoundingClientRect().height > 0 && [...main.children].some(el => el.getBoundingClientRect().bottom > footer.getBoundingClientRect().top - 10 || el.getBoundingClientRect().top < main.getBoundingClientRect().top - 1);
        const headerOverlap = !main.contains(header) && header.getBoundingClientRect().bottom > main.getBoundingClientRect().top - 10;
        return clipped || overlap || headerOverlap ? [index + 1] : [];
      }));
      if (overflow.length) throw new Error(`Presentation slides ${overflow.join(", ")} overflow. Split their information or select a less crowded layout, then rerun with --slide-plan PRESENTATION.json.`);
      for (let i = 0; i < plan.slides.length; i++) {
        const name = `slide-${String(i + 1).padStart(2, "0")}.png`;
        await page.locator(".slide").nth(i).screenshot({ path: path.join(scratch, name) });
        files.stills.push(path.join("slides", name));
      }
      await page.pdf({ path: path.join(scratch, files.pdf), printBackground: true, preferCSSPageSize: true });
    } finally { await browser.close(); }
    if (withVideo) {
      files.video = "presentation.mp4";
      // The same settled pixels, held for reading rather than forced into a short-form cut rate.
      const holds = plan.slides.map(slide => slide.seconds ?? (["table", "columns", "bars"].includes(slide.layout) ? 18 : 10));
      const concat = holds.map((seconds, i) => `file '${path.basename(files.stills[i])}'\nduration ${seconds}`).join("\n");
      await writeFile(path.join(scratch, "slides.ffconcat"), `ffconcat version 1.0\n${concat}\nfile '${path.basename(files.stills.at(-1))}'\n`);
      await runCommand("ffmpeg", ["-y", "-f", "concat", "-safe", "1", "-i", "slides.ffconcat", "-vf", "fps=30,format=yuv420p", "-t", String(holds.reduce((total, seconds) => total + seconds, 0)), "-c:v", "libx264", "-preset", "veryfast", "-movflags", "+faststart", "-an", files.video], { cwd: scratch });
    }
    await mkdir(path.join(project, "slides"), { recursive: true });
    for (const name of [...files.stills, files.pdf, ...(files.video ? [files.video] : [])]) await rename(path.join(scratch, path.basename(name)), path.join(project, name));
    return files;
  } finally { await rm(scratch, { recursive: true, force: true }); }
}
