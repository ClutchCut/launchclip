import { mkdir, mkdtemp, rm, writeFile, rename, readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { runCommand } from "../renderers/command.js";
import { presentationOverflow } from "./presentation_geometry.js";
import { recorderAvailability } from "../demo/record.js";

export async function exportPresentation(project, plan, { withVideo, env } = {}) {
  const { chromium, executablePath, ffmpeg, reasons } = await recorderAvailability({ env });
  if (!chromium || !executablePath || (withVideo && !ffmpeg)) throw new Error(`presentation export needs Chromium and Playwright${withVideo ? " and ffmpeg" : ""}: ${reasons.join("; ")}. The HTML preview is saved; use --plan-only to edit it.`);
  const scratch = await mkdtemp(path.join(project, ".presentation-"));
  const files = { pdf: "presentation.pdf", stills: [], contact_sheet: "contact-sheet.png" };
  try {
    const browser = await chromium.launch({ executablePath, headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
      await page.goto(pathToFileURL(path.join(project, "presentation.html")).href);
      await page.addStyleTag({ content: ".presentation-controls{display:none!important}" });
      await page.evaluate(async () => { document.querySelector(".presentation-controls")?.setAttribute("hidden",""); document.body.classList.add("static-media"); await document.fonts.ready; await Promise.all([...document.images].map(async image => {
        await image.decode();
        if(image.src.startsWith("data:image/gif;")){
          const still=document.createElement("canvas");still.width=image.naturalWidth;still.height=image.naturalHeight;
          still.getContext("2d").drawImage(image,0,0);image.src=still.toDataURL("image/png");await image.decode();
        }
      })); });
      const issues = await page.locator(".slide").evaluateAll(presentationOverflow, true);
      if (issues.length) {
        const overflow=[...new Set(issues.map(issue=>issue.slide))];
        await writeFile(path.join(project,"presentation-layout-issues.json"),JSON.stringify({schema:"launchclip.presentation-layout-issues.v1",issues},null,2)+"\n");
        const details=issues.slice(0,8).map(i=>`slide ${i.slide}${i.layer? ` layer ${i.layer}`:""}: ${i.message}`).join("; ");
        throw new Error(`Presentation slides ${overflow.join(", ")} overflow. ${details}. See presentation-layout-issues.json; repair only the affected layout, keeping exact content, then rerun with --slide-plan PRESENTATION.json.`);
      }
      await rm(path.join(project,"presentation-layout-issues.json"),{force:true});
      for (let i = 0; i < plan.slides.length; i++) {
        const name = `slide-${String(i + 1).padStart(2, "0")}.png`;
        await page.locator(".slide").nth(i).screenshot({ path: path.join(scratch, name) });
        files.stills.push(path.join("slides", name));
      }
      await page.pdf({ path: path.join(scratch, files.pdf), printBackground: true, preferCSSPageSize: true });
      const thumbs = await Promise.all(files.stills.map(async name => (await readFile(path.join(scratch, path.basename(name)))).toString("base64")));
      await page.setViewportSize({width:1500,height:900});
      await page.setContent(`<!doctype html><style>*{box-sizing:border-box}body{margin:0;background:#101820;color:#fff;font:18px Arial;padding:24px}main{display:grid;grid-template-columns:repeat(3,1fr);gap:20px}figure{margin:0}img{width:100%;display:block}figcaption{margin-top:7px;color:#b7c5d1}</style><main>${thumbs.map((data,i)=>`<figure><img src="data:image/png;base64,${data}"><figcaption>SLIDE ${String(i+1).padStart(2,"0")}</figcaption></figure>`).join("")}</main>`);
      await page.evaluate(async()=>Promise.all([...document.images].map(img=>img.decode())));
      await page.screenshot({path:path.join(scratch,files.contact_sheet),fullPage:true});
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
    for (const name of [...files.stills, files.pdf, files.contact_sheet, ...(files.video ? [files.video] : [])]) await rename(path.join(scratch, path.basename(name)), path.join(project, name));
    return files;
  } finally { await rm(scratch, { recursive: true, force: true }); }
}
