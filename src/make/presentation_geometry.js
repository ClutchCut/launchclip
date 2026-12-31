// Shared browser-side geometry gate for editing and checked exports.
export const presentationOverflow = slides => slides.flatMap((slide, index) => {
        const within = slide.getBoundingClientRect();
        const gap = 10 * within.width / 1920;
        const clipped = [...slide.querySelectorAll("header, main, footer, h1, h2, li, td, th, article, .bar, .picture, .slide-copy")].some(el => {
          const box = el.getBoundingClientRect();
          return box.width > 0 && (box.top < within.top - 1 || box.left < within.left - 1 || box.bottom > within.bottom + 1 || box.right > within.right + 1);
        });
        const blockOverflow = [...slide.querySelectorAll(".composition-block")].some(block => {
          const boundary=block.getBoundingClientRect();
          return block.scrollHeight > block.clientHeight+2 || block.scrollWidth > block.clientWidth+2 || [...block.querySelectorAll("p,h2,li,strong,blockquote,.block-flow,.block-chart")].some(el=>{const r=el.getBoundingClientRect();return r.top<boundary.top-1||r.bottom>boundary.bottom+1||r.left<boundary.left-1||r.right>boundary.right+1;});
        });
        const header = slide.querySelector("header");
        const main = slide.querySelector("main");
        const footer = slide.querySelector("footer");
        const overlap = main.getBoundingClientRect().height > 0 && [...main.children].some(el => el.getBoundingClientRect().bottom > footer.getBoundingClientRect().top - gap || el.getBoundingClientRect().top < main.getBoundingClientRect().top - 1);
        const headerOverlap = !main.contains(header) && header.getBoundingClientRect().bottom > main.getBoundingClientRect().top - gap;
        return clipped || blockOverflow || overlap || headerOverlap ? [index + 1] : [];
      });
