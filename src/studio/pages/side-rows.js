// What the studio's sidebar lists, worked out from what the APIs say: kept apart from the page so it can be tested.
const shootLink = (key, view, video) => `/shoot?b=${encodeURIComponent(key)}${view ? `&view=${view}` : ""}${video ? `&v=${encodeURIComponent(video)}` : ""}`;

/** Where one video of a block stands: [the word shown, the step a click opens, done]. project: its /api/projects entry. */
export function videoStatus(video, project) {
  if (project?.approved) return ["Approved", "draft", true];
  if (video.render) return [project?.drafts > 1 ? `${project.drafts} drafts` : "Review", "draft", false];
  // Two steps a video: capture happens on the storyboard's cards, so everything before a draft opens the storyboard.
  if (video.kind === "filmed" && video.filmed && video.filmed < video.scenes) return [`${video.filmed} of ${video.scenes} captured`, "storyboard", false];
  return [video.state === "ready" ? "Ready to make" : "Storyboard", "storyboard", false];
}

/** A video's shape from its size ({width, height}) or a plan's aspect ("16:9"): "wide", "tall", "square", or null when neither is known. */
export function videoShape(project, aspect) {
  const [width, height] = project?.width && project?.height ? [project.width, project.height] : String(aspect ?? "").split(":").map(Number);
  if (!(width > 0 && height > 0)) return null;
  return width / height > 1.1 ? "wide" : width / height < 0.9 ? "tall" : "square";
}

/** Seconds as the sidebar shows a length ("0:44", "20:00"), or null. */
export const videoLength = (seconds) => (seconds > 0 ? `${Math.floor(Math.round(seconds) / 60)}:${String(Math.round(seconds) % 60).padStart(2, "0")}` : null);

/** Every row of the list: [{group: "In progress"|"Done", block, title, status, href, key, also: its key on the review page, note, remove: the query DELETE /api/video takes (null: not from here), last: a block's only video, shape, length}] from what the APIs said. note: the block's name, only when two rows share a title. */
export function sideRows(blocks, overviews, projects) {
  const inBlock = (key) => blocks.some((block) => key.startsWith(block.key === "." ? "videos/" : `${block.key}/videos/`));
  const rows = blocks.flatMap((block, index) => {
    const videos = overviews[index]?.videos ?? [];
    const aspect = overviews[index]?.aspect;
    if (!videos.length) return [{ group: "In progress", block: block.name, title: overviews[index]?.title ?? block.name, status: "Storyboard", href: shootLink(block.key), key: `b:${block.key}`, remove: `b=${encodeURIComponent(block.key)}`, last: true, shape: videoShape(null, aspect), length: null }];
    return videos.map((video) => {
      const projectKey = block.key === "." ? `videos/${video.id}` : `${block.key}/videos/${video.id}`;
      const project = projects.find((entry) => entry.key === projectKey);
      const [status, view, done] = videoStatus(video, project);
      return { group: done ? "Done" : "In progress", block: block.name, title: video.title, status, href: shootLink(block.key, view, video.id), key: `v:${block.key}/${video.id}`, also: `p:${projectKey}`, remove: `b=${encodeURIComponent(block.key)}&v=${encodeURIComponent(video.id)}`, last: videos.length === 1, shape: videoShape(project, aspect), length: videoLength(project?.seconds) };
    });
  });
  // A project made outside a block is a video of its own: its storyboard on the Storyboard page until it is rendered, then the review page.
  for (const project of projects.filter((entry) => !inBlock(entry.key))) {
    rows.push({ group: project.approved ? "Done" : "In progress", block: null, title: project.name, status: project.approved ? "Approved" : project.open ? `${project.open} open notes` : project.latest ? "Review" : project.planned ? "Storyboard" : "No draft", href: project.latest || !project.planned ? `/review?p=${encodeURIComponent(project.key)}` : shootLink(project.key, "storyboard", "video"), key: `p:${project.key}`, also: `v:${project.key}/video`, remove: project.key === "." ? null : `p=${encodeURIComponent(project.key)}`, shape: videoShape(project), length: videoLength(project.seconds) });
  }
  const count = (title) => rows.filter((row) => row.title === title).length;
  return rows.map((row) => ({ ...row, note: row.block && count(row.title) > 1 ? row.block : null }));
}

/** What the delete dialog asks about a row. A block's last video takes the block folder with it. */
export function deleteWording(row) {
  const restore = "so you can restore it from there.";
  if (row.key.startsWith("b:")) return `Delete ${row.title}? The shoot block folder moves to the Trash, ${restore}`;
  const whole = row.last ? ` It is the last video of ${row.block}, so the shoot block folder goes with it.` : "";
  return `Delete ${row.title}? The project folder moves to the Trash, ${restore}${whole}`;
}

/** Which row the address ({pathname, search}) is on. */
export function currentKey(where) {
  const query = new URLSearchParams(where.search);
  if (where.pathname === "/shoot") return query.get("v") ? `v:${query.get("b")}/${query.get("v")}` : `b:${query.get("b")}`;
  if (where.pathname === "/review") return `p:${query.get("p") ?? "."}`;
  return where.pathname === "/" ? "library" : null;
}
