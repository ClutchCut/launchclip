import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { mediaSkip } from "./helpers/media.js";
import { renderPresentationHtml, validatePresentation } from "../src/make/presentation.js";

const deck = {
  title: "Quarterly review",
  theme: "light",
  slides: [
    { layout: "title", title: "Quarterly review", body: "Decisions for the next quarter" },
    { layout: "columns", title: "Priorities", columns: [
      { heading: "Engineering", items: ["Ship <script>alert(1)</script> safely", "Improve export reliability"] },
      { heading: "Sales", items: ["Review pilot feedback", "Confirm renewal criteria"] }
    ] },
    { layout: "table", title: "Budget", headers: ["Category", "Planned", "Actual"], rows: [
      ["Infrastructure", "$4,000", "$3,800"], ["Support", "$1,000", "$900"],
      ["Research", "$2,000", "$1,800"], ["Design", "$1,000", "$950"]
    ], source: "Internal planning sheet" }
  ]
};

test("meeting slides retain dense supplied copy, with escaped HTML", () => {
  const html = renderPresentationHtml(validatePresentation(deck));
  assert.match(html, /1920px/);
  assert.match(html, /1080px/);
  assert.match(html, /\$3,800/);
  assert.match(html, /Internal planning sheet/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(html, /<script>alert\(1\)<\/script>/);
  assert.equal((html.match(/class="slide /g) ?? []).length, deck.slides.length);
});

test("presentation rejects invalid column counts, table rows and durations", () => {
  assert.throws(() => validatePresentation({ ...deck, slides: [] }), /slides/);
  assert.throws(() => validatePresentation({ ...deck, slides: [{ ...deck.slides[1], columns: [] }] }), /columns/);
  assert.throws(() => validatePresentation({ ...deck, slides: [{ ...deck.slides[2], rows: [["Only one cell"]] }] }), /row/);
  assert.throws(() => validatePresentation({ ...deck, slides: [{ ...deck.slides[0], seconds: -1 }] }), /seconds/);
});

test("runMake routes an authored presentation without calling the video planner or model", async (t) => {
  const cwd = await mkdtemp(path.join(os.tmpdir(), "launchclip-presentation-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  await writeFile(path.join(cwd, "slides.json"), JSON.stringify(deck));
  const { runMake } = await import("../src/make/index.js");
  const report = await runMake("Quarterly review", { format: "presentation", slidePlan: "slides.json", cwd, out: "meeting", planOnly: true }, {
    env: {}, client: { client: { runStructured() { assert.fail("authored plan must not call model"); } } }, finish() { assert.fail("video finish must not run"); }
  });
  assert.equal(report.routing.lane, "presentation");
  assert.equal(report.presentation.slides, 3);
  assert.equal(report.presentation.files.html, "presentation.html");
  const written = JSON.parse(await readFile(path.join(report.project, "PRESENTATION.json"), "utf8"));
  assert.deepEqual(written.slides, deck.slides);
});

test("make CLI recognizes presentation and writes the preview receipt", async (t) => {
  const cwd = await mkdtemp(path.join(os.tmpdir(), "launchclip-presentation-cli-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const input = path.join(cwd, "slides.json");
  await writeFile(input, JSON.stringify(deck));
  let stdout = "";
  const { runCli } = await import("../src/cli.js");
  await runCli(["make", "Quarterly review", "--format", "presentation", "--slide-plan", input, "--plan-only", "--out", path.join(cwd, "meeting"), "--json"], {
    stdout: { write: (chunk) => { stdout += chunk; } }, stderr: { write() {} }
  });
  const report = JSON.parse(stdout);
  assert.equal(report.routing.lane, "presentation");
  assert.equal(report.presentation.files.html, "presentation.html");
  assert.equal(report.presentation.files.pdf, undefined);
  assert.equal(JSON.parse(await readFile(path.join(report.project, "MAKE.json"), "utf8")).presentation.slides, 3);
});

test("headless planning chooses meeting layouts and repairs an invalid model response", async (t) => {
  const cwd = await mkdtemp(path.join(os.tmpdir(), "launchclip-presentation-model-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const calls = [];
  const { runPresentation } = await import("../src/make/presentation.js");
  const report = await runPresentation("Use the exact budget figures", { cwd, planOnly: true }, {
    env: {}, client: { provider: "test", model: "fake", client: { runStructured: async (request) => {
      calls.push(request);
      if(request.schemaName==="launchclip_presentation_direction")return {value:{direction_json:JSON.stringify({direction:{audience:"Finance team",objective:"Review figures",response:"Clarity",thesis:"Accurate budget",narrative:"Review",artDirection:"Editorial"},outline:[{claim:"Actual figures",intent:"Review budget",visual:"Table"}]})}};
      return { value: { presentation_json: JSON.stringify(calls.length === 2 ? { ...deck, slides: [] } : deck) } };
    } } }
  });
  assert.equal(calls.length, 3);
  assert.match(calls[0].instructions, /creative director/);
  assert.match(calls[1].instructions, /not a social carousel or video/);
  assert.match(calls[1].input, /Accurate budget/);
  assert.match(calls[2].input, /slides must contain/);
  assert.equal(report.presentation.slides, 3);
});

test("presentation does not silently accept incompatible format or video flags", async () => {
  const { runPresentation } = await import("../src/make/presentation.js");
  await assert.rejects(runPresentation("Meeting", { aspect: "9:16" }), /16:9/);
  await assert.rejects(runPresentation("Meeting", { planOnly: true, withVideo: true }), /requires rendering/);
});

test("rendered deck exports 16:9 PNGs, PDF, and exactly timed silent video", { skip: mediaSkip() }, async (t) => {
  const { recorderAvailability } = await import("../src/demo/record.js");
  const available = await recorderAvailability();
  if (!available.ok) return t.skip(available.reasons.join("; "));
  const cwd = await mkdtemp(path.join(os.tmpdir(), "launchclip-presentation-media-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const { runPresentation } = await import("../src/make/presentation.js");
  const { runCommand } = await import("../src/renderers/command.js");
  const slides = [{ ...deck.slides[0], seconds: 1 }, { ...deck.slides[2], seconds: 2 }];
  await writeFile(path.join(cwd, "slides.json"), JSON.stringify({ ...deck, slides }));
  const report = await runPresentation("Quarterly review", { cwd, slidePlan: "slides.json", withVideo: true });
  assert.equal(report.presentation.checked, true);
  assert.equal(report.presentation.files.stills.length, 2);
  const png = await readFile(path.join(report.project, report.presentation.files.stills[1]));
  assert.equal(png.readUInt32BE(16), 1920);
  assert.equal(png.readUInt32BE(20), 1080);
  const pdf = await readFile(path.join(report.project, report.presentation.files.pdf));
  assert.equal(pdf.subarray(0, 4).toString(), "%PDF");
  const probe = await runCommand("ffprobe", ["-v", "error", "-show_entries", "stream=width,height,codec_type,duration", "-of", "json", path.join(report.project, report.final)]);
  const { streams } = JSON.parse(probe.stdout);
  assert.equal(streams.length, 1);
  assert.equal(streams[0].codec_type, "video");
  assert.equal(streams[0].width, 1920);
  assert.equal(streams[0].height, 1080);
  assert.ok(Math.abs(Number(streams[0].duration) - 3) < 0.05, streams[0].duration);
});

test("rendering rejects overfull content rather than silently clipping it", { skip: mediaSkip() }, async (t) => {
  const { recorderAvailability } = await import("../src/demo/record.js");
  const available = await recorderAvailability();
  if (!available.chromium || !available.executablePath) return t.skip(available.reasons.join("; "));
  const cwd = await mkdtemp(path.join(os.tmpdir(), "launchclip-presentation-overflow-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const { runPresentation } = await import("../src/make/presentation.js");
  const slides = [{ layout: "content", title: "Dense", items: Array.from({ length: 8 }, (_, i) => `Item ${i}: ${"Required details. ".repeat(60)}`) }];
  await writeFile(path.join(cwd, "slides.json"), JSON.stringify({ title: "Overflow", slides }));
  await assert.rejects(runPresentation("Overflow", { cwd, out: "deck", slidePlan: "slides.json" }), /slides 1 overflow/);
  const receipt = JSON.parse(await readFile(path.join(cwd, "deck", "MAKE.json"), "utf8"));
  assert.equal(receipt.status, "failed");
  assert.equal(receipt.presentation.checked, false);
});

test("compact slides support more content while preserving all text", () => {
  const items = Array.from({ length: 10 }, (_, i) => `Required point ${i + 1}`);
  const dense = { title: "Detailed plan", theme: "professional", slides: [{ layout: "content", title: "Actions", density: "compact", items }] };
  const html = renderPresentationHtml(dense);
  assert.match(html, /class="slide content compact/);
  assert.match(html, /Required point 10/);
  assert.throws(() => validatePresentation({ ...dense, slides: [{ ...dense.slides[0], density: "comfortable" }] }), /items/);
});

test("supplied images are embedded with alt text and the existing style pack fonts", async (t) => {
  const cwd = await mkdtemp(path.join(os.tmpdir(), "launchclip-presentation-image-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  // A real one-pixel PNG; the render integration test exercises a full frame.
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jDbcAAAAASUVORK5CYII=", "base64");
  await writeFile(path.join(cwd, "example.png"), png);
  const slides = [{ layout: "content", title: "Photo evidence", items: ["See the reference image"], image: { src: "example.png", alt: "Reference image", position: "left", fit: "contain" } }];
  await writeFile(path.join(cwd, "slides.json"), JSON.stringify({ title: "Photos", theme: "indie", slides }));
  const { runPresentation } = await import("../src/make/presentation.js");
  const report = await runPresentation("Review", { cwd, out: "deck", slidePlan: "slides.json", assets: cwd, style: "minimal-tech", planOnly: true });
  const html = await readFile(path.join(report.project, report.presentation.files.html), "utf8");
  assert.match(html, /data:image\/png;base64,/);
  assert.match(html, /alt="Reference image"/);
  assert.match(html, /Space Grotesk/);
  assert.match(html, /data:font\/woff2;base64,/);
  assert.equal(report.presentation.style, "minimal-tech");
  assert.equal(report.presentation.images, 1);
});

test("image sources must stay within the supplied asset directory", async (t) => {
  const cwd = await mkdtemp(path.join(os.tmpdir(), "launchclip-presentation-path-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const { mkdir } = await import("node:fs/promises");
  await mkdir(path.join(cwd, "assets"));
  await writeFile(path.join(cwd, "outside.png"), "private");
  const slides = [{ layout: "visual", title: "Image", image: { src: "../outside.png", alt: "Outside" } }];
  await writeFile(path.join(cwd, "slides.json"), JSON.stringify({ title: "Photos", slides }));
  const { runPresentation } = await import("../src/make/presentation.js");
  await assert.rejects(runPresentation("Review", { cwd, slidePlan: "slides.json", assets: "assets", planOnly: true }), /inside|relative/);
});

test("image generation is opt-in, uses still-only requests and closes the existing generator", async (t) => {
  const cwd = await mkdtemp(path.join(os.tmpdir(), "launchclip-presentation-generated-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const { preparePresentationImages } = await import("../src/make/presentation_assets.js");
  const photo = path.resolve("examples/story/cinematic-16x9/assets/photos/dawn-ridge.jpg");
  const plan = { title: "Vision", slides: [{ layout: "visual", title: "Future", image: { prompt: "An original abstract mountain landscape", alt: "Abstract mountains" } }] };
  const context = { project: cwd, root: cwd, prompt: "A vision deck", adapters: {} };
  await assert.rejects(preparePresentationImages(plan, { ...context, options: {} }), /opt in/);
  const preview = await preparePresentationImages(plan, { ...context, options: { planOnly: true } });
  assert.equal(preview.size, 0);
  assert.ok(plan.slides[0].image.prompt);
  const requests = [];
  let closed = false;
  const options = { generate: "local", budget: "1usd" };
  const images = await preparePresentationImages(plan, { ...context, options, adapters: { presentationGenerator: async (ctx) => {
    assert.equal(ctx.options.budget, "1usd");
    return { findShot: async (request) => { requests.push(request); return { file: photo }; }, close: async () => { closed = true; } };
  } } });
  assert.equal(requests.length, 1);
  assert.equal(requests[0].type, "image");
  assert.equal(requests[0].keyframeOnly, true);
  assert.equal(closed, true);
  assert.match(images.get(0), /^data:image\/jpeg;base64,/);
  assert.match(plan.slides[0].image.src, /^presentation-assets\//);
  assert.equal(plan.slides[0].image.prompt, undefined);
});

test("actual themed image slide exports using the bundled typography", { skip: mediaSkip() }, async (t) => {
  const { recorderAvailability } = await import("../src/demo/record.js");
  const available = await recorderAvailability();
  if (!available.chromium || !available.executablePath) return t.skip(available.reasons.join("; "));
  const cwd = await mkdtemp(path.join(os.tmpdir(), "launchclip-presentation-image-render-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const { runPresentation } = await import("../src/make/presentation.js");
  const assets = path.resolve("examples/story/cinematic-16x9/assets/photos");
  const slides = [{ layout: "title", title: "Go further, together", body: "A sharper focus", image: { src: "dawn-ridge.jpg", alt: "Illustrated mountains at sunrise", position: "right", size: "half", fit: "cover" } }];
  await writeFile(path.join(cwd, "slides.json"), JSON.stringify({ title: "Next quarter", theme: "indie", slides }));
  const report = await runPresentation("Next quarter", { cwd, slidePlan: "slides.json", assets });
  assert.equal(report.presentation.checked, true);
  assert.equal(report.presentation.images, 1);
  assert.equal(report.presentation.style, "paper-collage");
  assert.ok((await readFile(path.join(report.project, report.presentation.files.stills[0]))).length > 10000);
  const reexport = await runPresentation("Next quarter", { cwd, slidePlan: path.join(report.project, "PRESENTATION.json"), out: "reexport", planOnly: true });
  assert.equal(reexport.presentation.images, 1);
  assert.equal(reexport.presentation.style, "paper-collage");
});

test("creative directions and compositional blocks are expressive but bounded", async () => {
  const sample=JSON.parse(await readFile("examples/presentations/creative-direction.json","utf8"));
  const html=renderPresentationHtml(sample);
  assert.match(html,/composition-grid/);
  assert.match(html,/data-reveal="2"/);
  assert.match(html,/A good street is more than a route/);
  const invalid=structuredClone(sample);
  invalid.slides[1].blocks[1].y=1;
  assert.throws(()=>validatePresentation(invalid),/overlaps/);
  invalid.slides[1].blocks[1].y=5;
  invalid.slides[1].blocks[1].text="<script>alert(1)</script>";
  assert.doesNotMatch(renderPresentationHtml(invalid),/<script>alert\(1\)<\/script>/);
  invalid.slides[1].blocks[1].w=13;
  assert.throws(()=>validatePresentation(invalid),/fit the 12/);
  invalid.slides[1].blocks[1].w=7;
  invalid.slides[1].blocks[1].html="<iframe>";
  assert.throws(()=>validatePresentation(invalid),/does not support html/);
});

test("browser edits text and pictures in place, saving portable plan and offline HTML", {skip:mediaSkip()}, async t=>{
  const {recorderAvailability}=await import("../src/demo/record.js");
  const {chromium,executablePath,reasons}=await recorderAvailability();
  if(!chromium||!executablePath)return t.skip(reasons.join("; "));
  const cwd=await mkdtemp(path.join(os.tmpdir(),"launchclip-edit-deck-"));
  t.after(()=>rm(cwd,{recursive:true,force:true}));
  const assets=path.resolve("examples/story/cinematic-16x9/assets/photos");
  const slides=[{layout:"title",title:"Original title",body:"Original subtitle",image:{src:"dawn-ridge.jpg",alt:"Mountains"}},{layout:"composition",title:"Next slide",notes:"A private speaker cue",blocks:[{type:"statement",x:1,y:1,w:12,h:6,text:"Original statement",reveal:1}]}];
  await writeFile(path.join(cwd,"deck.json"),JSON.stringify({title:"Edit test",slides}));
  const {runPresentation}=await import("../src/make/presentation.js");
  const report=await runPresentation("Edit test",{cwd,slidePlan:"deck.json",assets,planOnly:true});
  const browser=await chromium.launch({executablePath,headless:true});
  try{
    const page=await browser.newPage({viewport:{width:1280,height:720},acceptDownloads:true});
    const errors=[];page.on("pageerror",e=>errors.push(e.message));
    const {pathToFileURL}=await import("node:url");
    await page.goto(pathToFileURL(path.join(report.project,"presentation.html")).href);
    await page.locator("#start-edit").click();
    await page.locator("[data-field=title]").first().fill("Edited title");
    await page.locator("figure.picture").first().click();
    await page.locator("#fit-cover").click();
    await page.locator("#image-alt").fill("Edited mountain");
    await page.locator("#image-alt").blur();
    const pixel=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jDbcAAAAASUVORK5CYII=","base64");
    await page.locator("#replace-image").setInputFiles({name:"new.png",mimeType:"image/png",buffer:pixel});
    await page.waitForFunction(()=>document.querySelector("figure img").src.startsWith("data:image/png"));
    const [jsonDownload]=await Promise.all([page.waitForEvent("download"),page.locator("#download-plan").click()]);
    const json=path.join(cwd,"edited.json");await jsonDownload.saveAs(json);
    const changed=JSON.parse(await readFile(json,"utf8"));
    assert.equal(changed.slides[0].title,"Edited title");
    assert.equal(changed.slides[0].image.fit,"cover");
    assert.equal(changed.slides[0].image.alt,"Edited mountain");
    assert.match(changed.slides[0].image.data,/^data:image\/png;base64,/);
    const [htmlDownload]=await Promise.all([page.waitForEvent("download"),page.locator("#download-html").click()]);
    const edited=path.join(cwd,"edited.html");await htmlDownload.saveAs(edited);
    await page.goto(pathToFileURL(edited).href);
    assert.equal(await page.locator("h1").first().innerText(),"Edited title");
    assert.equal(await page.locator("figure img").first().getAttribute("alt"),"Edited mountain");
    await page.locator("#toggle-reveals").click();
    await page.locator("body").click({position:{x:2,y:2}});
    await page.keyboard.press("End");
    await page.waitForFunction(()=>document.querySelector("[data-reveal]").classList.contains("reveal-pending"));
    await page.keyboard.press("ArrowRight");
    await page.waitForFunction(()=>!document.querySelector("[data-reveal]").classList.contains("reveal-pending"));
    assert.deepEqual(errors,[]);
    const rendered=await runPresentation("Edited",{cwd,slidePlan:json,out:"edited-export",planOnly:true});
    assert.equal(rendered.presentation.images,1);
    assert.match(await readFile(path.join(rendered.project,"presentation.html"),"utf8"),/Edited title/);
  }finally{await browser.close();}
});

test("creative sample renders contact sheet and refuses block overflow",{skip:mediaSkip()},async t=>{
  const {recorderAvailability}=await import("../src/demo/record.js");
  const available=await recorderAvailability();
  if(!available.chromium||!available.executablePath)return t.skip(available.reasons.join("; "));
  const cwd=await mkdtemp(path.join(os.tmpdir(),"launchclip-composition-"));
  t.after(()=>rm(cwd,{recursive:true,force:true}));
  const {runPresentation}=await import("../src/make/presentation.js");
  const fixture=path.resolve("examples/presentations/creative-direction.json");
  const report=await runPresentation("Creative example",{cwd,slidePlan:fixture,out:"good"});
  assert.equal(report.presentation.visual_review,"required");
  const sheet=await readFile(path.join(report.project,report.presentation.files.contact_sheet));
  assert.equal(sheet.readUInt32BE(16),1500);
  const overflow={title:"Dense composition",slides:[{layout:"composition",title:"Too much",blocks:[{type:"statement",x:1,y:1,w:2,h:1,text:"Excessively dense wording ".repeat(24)}]}]};
  const file=path.join(cwd,"overflow.json");await writeFile(file,JSON.stringify(overflow));
  await assert.rejects(runPresentation("Overflow",{cwd,slidePlan:file,out:"bad"}),/slides 1 overflow/);
});

test("freeform canvas supports safely layered art direction and multiple asset slots", async()=>{
  const {presentationImageSlots}=await import("../src/make/presentation_canvas.js");
  const fixture=JSON.parse(await readFile("examples/presentations/canvas-product.json","utf8"));
  const html=renderPresentationHtml(fixture);
  assert.match(html,/canvas-surface/);
  assert.match(html,/layer-shape/);
  assert.match(html,/data-edit-image="elements\.[0-9]+\.image"/);
  const slots=presentationImageSlots(fixture);
  assert.equal(slots.length,3);
  assert.notEqual(slots.at(-1).key,slots.at(-2).key);
  const invalid=structuredClone(fixture);
  invalid.slides[0].background="url(https://example.com)";
  assert.throws(()=>validatePresentation(invalid),/structured gradient/);
  invalid.slides[0].background="#000000";
  invalid.slides[0].elements[0].w=1921;
  assert.throws(()=>validatePresentation(invalid),/must be 1/);
  invalid.slides[0].elements[0].w=10;
  invalid.slides[0].elements[0].html="<script>";
  assert.throws(()=>validatePresentation(invalid),/does not support html/);
});

test("freeform editor independently edits two images, layer size and geometry and re-renders both assets",{skip:mediaSkip()},async t=>{
  const {recorderAvailability}=await import("../src/demo/record.js");
  const {chromium,executablePath,reasons}=await recorderAvailability();
  if(!chromium||!executablePath)return t.skip(reasons.join("; "));
  const cwd=await mkdtemp(path.join(os.tmpdir(),"launchclip-canvas-edit-"));
  t.after(()=>rm(cwd,{recursive:true,force:true}));
  const {runPresentation}=await import("../src/make/presentation.js");
  const {pathToFileURL}=await import("node:url");
  const assets=path.resolve("examples/story/cinematic-16x9/assets");
  const plan={title:"Freeform",slides:[{layout:"canvas",title:"Two photos",background:"#ffffff",elements:[
    {type:"shape",x:0,y:0,w:1920,h:1080,shape:"rect",fill:"#eeeeee"},
    {type:"text",x:100,y:150,w:1600,h:130,fontSize:90,text:"Original title",color:"#111111"},
    {type:"image",x:100,y:350,w:800,h:530,image:{src:"photos/dawn-ridge.jpg",alt:"Mountain",fit:"cover"}},
    {type:"image",x:1000,y:350,w:820,h:530,image:{src:"media/dashboard.png",alt:"Dashboard",fit:"contain"}}
  ]}]};
  await writeFile(path.join(cwd,"plan.json"),JSON.stringify(plan));
  const report=await runPresentation("Freeform",{cwd,assets,slidePlan:"plan.json",planOnly:true});
  assert.equal(report.presentation.images,2);
  const browser=await chromium.launch({executablePath,headless:true});
  try{
    const page=await browser.newPage({viewport:{width:1280,height:720},acceptDownloads:true});
    const errors=[];page.on("pageerror",e=>errors.push(e.message));
    await page.goto(pathToFileURL(path.join(report.project,"presentation.html")).href);
    await page.locator("#start-edit").click();
    const title=page.locator('[data-field="elements.1.text"]');
    await title.click();await title.fill("A new title");
    await page.locator("#layer-fontSize").fill("76");await page.locator("#layer-fontSize").blur();
    await page.locator("#layer-y").fill("170");await page.locator("#layer-y").blur();
    const figures=page.locator("[data-edit-image]");
    await figures.nth(1).click();await page.locator("#fit-cover").click();
    await page.locator("#image-alt").fill("Replaced screenshot");await page.locator("#image-alt").blur();
    const pixel=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jDbcAAAAASUVORK5CYII=","base64");
    await page.locator("#replace-image").setInputFiles({name:"new.png",mimeType:"image/png",buffer:pixel});
    await page.waitForFunction(()=>document.querySelectorAll("[data-edit-image] img")[1].alt==="Replaced screenshot"&&document.querySelectorAll("[data-edit-image] img")[1].src.startsWith("data:image/png"));
    const [download]=await Promise.all([page.waitForEvent("download"),page.locator("#download-plan").click()]);
    const edited=path.join(cwd,"edited.json");await download.saveAs(edited);
    const e=JSON.parse(await readFile(edited,"utf8")).slides[0].elements;
    assert.equal(e[1].text,"A new title");assert.equal(e[1].fontSize,76);assert.equal(e[1].y,170);
    assert.match(e[2].image.data,/^data:image\/jpeg;base64,/);assert.equal(e[2].image.alt,"Mountain");
    assert.match(e[3].image.data,/^data:image\/png;base64,/);assert.equal(e[3].image.alt,"Replaced screenshot");assert.equal(e[3].image.fit,"cover");
    assert.equal(await page.locator("#editor-slide-count").innerText(),"1 of 1");
    assert.equal(await page.locator("#inspector-title").innerText(),"Image");
    assert.deepEqual(errors,[]);
    const exported=await runPresentation("Edited",{cwd,slidePlan:edited,out:"reexport"});
    assert.equal(exported.presentation.images,2);assert.equal(exported.presentation.checked,true);
  } finally {await browser.close();}
});

test("two distinct art-directed canvases render and overlapping visible text refuses export",{skip:mediaSkip()},async t=>{
  const {recorderAvailability}=await import("../src/demo/record.js");const a=await recorderAvailability();
  if(!a.chromium||!a.executablePath)return t.skip(a.reasons.join("; "));
  const cwd=await mkdtemp(path.join(os.tmpdir(),"launchclip-canvas-render-"));t.after(()=>rm(cwd,{recursive:true,force:true}));
  const {runPresentation}=await import("../src/make/presentation.js");
  for(const sample of ["canvas-editorial","canvas-product"]){
    const report=await runPresentation(sample,{cwd,slidePlan:path.resolve("examples/presentations",sample+".json"),assets:path.resolve("examples/story/cinematic-16x9/assets"),out:sample});
    assert.equal(report.presentation.files.stills.length,5);
    assert.equal(report.presentation.checked,true);
  }
  const plan={title:"Overlap",slides:[{layout:"canvas",title:"Overlap",elements:[{type:"text",text:"One",x:50,y:50,w:500,h:200,fontSize:80},{type:"text",text:"Two",x:60,y:60,w:500,h:200,fontSize:80}]}]};
  await writeFile(path.join(cwd,"bad.json"),JSON.stringify(plan));
  await assert.rejects(runPresentation("Overlap",{cwd,slidePlan:"bad.json",out:"bad"}),/slides 1 overflow/);
});

test("editor workspace navigates real thumbnails, resizes a layer and preserves clean playback",{skip:mediaSkip()},async t=>{
  const {recorderAvailability}=await import("../src/demo/record.js");
  const {chromium,executablePath,reasons}=await recorderAvailability();
  if(!chromium||!executablePath)return t.skip(reasons.join("; "));
  const cwd=await mkdtemp(path.join(os.tmpdir(),"launchclip-workspace-"));t.after(()=>rm(cwd,{recursive:true,force:true}));
  const {runPresentation}=await import("../src/make/presentation.js");
  const {pathToFileURL}=await import("node:url");
  const fixture={title:"Workspace",slides:[
    {layout:"canvas",title:"Cover",elements:[{type:"text",x:100,y:100,w:900,h:200,fontSize:80,text:"Cover"}]},
    {layout:"canvas",title:"Detail",elements:[{type:"text",x:100,y:100,w:900,h:200,fontSize:80,text:"Detail"}]}]};
  await writeFile(path.join(cwd,"plan.json"),JSON.stringify(fixture));const report=await runPresentation("Workspace",{cwd,slidePlan:"plan.json",planOnly:true});
  const browser=await chromium.launch({executablePath,headless:true});
  try{
    const page=await browser.newPage({viewport:{width:1568,height:1003},acceptDownloads:true});
    const errors=[];page.on("pageerror",e=>errors.push(e.message));
    await page.goto(pathToFileURL(path.join(report.project,"presentation.html")).href);
    await page.locator("#start-edit").click();
    assert.equal(await page.locator(".slide-thumb").count(),2);
    assert.equal(await page.locator("#prev-edit").isDisabled(),true);
    await page.getByRole("button",{name:"Slide 2: Detail"}).click();
    assert.equal(await page.locator("#editor-slide-count").innerText(),"2 of 2");
    assert.equal(await page.locator("#next-edit").isDisabled(),true);
    const layer=page.locator("#deck-pages .editor-active .layer-text");
    await layer.click();
    assert.equal(await page.locator("#inspector-title").innerText(),"Text");
    const handle=await layer.locator(".handle-se").boundingBox();
    await page.mouse.move(handle.x+handle.width/2,handle.y+handle.height/2);
    await page.mouse.down();await page.mouse.move(handle.x+handle.width/2+20,handle.y+handle.height/2+14,{steps:4});await page.mouse.up();
    const w=Number(await page.locator("#layer-w").inputValue());assert.ok(w>900,w);
    const m=await layer.locator(".move-handle").boundingBox();
    await page.mouse.move(m.x+m.width/2,m.y+m.height/2);await page.mouse.down();await page.mouse.move(m.x+m.width/2+14,m.y+m.height/2+10,{steps:4});await page.mouse.up();
    const x=Number(await page.locator("#layer-x").inputValue());assert.ok(x>100,x);
    const widthBefore=await page.locator("#deck-pages .editor-active .slide").evaluate(el=>el.getBoundingClientRect().width);
    await page.locator("#zoom-in").click();
    const widthAfter=await page.locator("#deck-pages .editor-active .slide").evaluate(el=>el.getBoundingClientRect().width);
    assert.ok(widthAfter>widthBefore);await page.locator("#zoom-reset").click();
    await page.locator("#prev-edit").click();
    assert.equal(await page.locator("#inspector-title").innerText(),"Properties");
    const [download]=await Promise.all([page.waitForEvent("download"),page.locator("#download-html").click()]);
    const edited=path.join(cwd,"edited.html");await download.saveAs(edited);
    await page.goto(pathToFileURL(edited).href);
    assert.equal(await page.locator(".slide").count(),2);
    assert.equal(await page.locator(".selection-overlay").count(),0);
    assert.equal(await page.locator(".editor-shell").isVisible(),false);
    await page.locator("#start-edit").click();
    await page.getByRole("button",{name:"Slide 2: Detail"}).click();
    assert.equal(await page.locator("#deck-pages .editor-active .layer-text").evaluate(el=>parseFloat(el.style.width)),w);
    await page.setViewportSize({width:390,height:844});
    assert.equal(await page.locator(".editor-header").isVisible(),true);
    assert.ok(await page.locator("#deck-pages").evaluate(el=>el.clientWidth<=390));
    assert.deepEqual(errors,[]);
  }finally{await browser.close();}
});
