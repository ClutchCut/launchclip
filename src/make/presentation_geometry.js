// Shared browser-side geometry gate for editing and checked exports.
export const presentationOverflow = slides => slides.flatMap((slide, index) => {
        const within = slide.getBoundingClientRect();
        const gap = 10 * within.width / 1920;
        if (slide.classList.contains("canvas")) {
          const layers=[...slide.querySelectorAll(".canvas-layer")];
          const outside = layers.some(layer=>{
            const box=layer.getBoundingClientRect();
            if(box.left<within.left-1||box.top<within.top-1||box.right>within.right+1||box.bottom>within.bottom+1)return true;
            if(!layer.matches(".layer-text,.layer-chart,.layer-table"))return false;
            const inner=layer.firstElementChild?.getBoundingClientRect();
            return layer.scrollWidth>layer.clientWidth+2||layer.scrollHeight>layer.clientHeight+2||!inner||inner.left<box.left-1||inner.top<box.top-1||inner.right>box.right+1||inner.bottom>box.bottom+1;
          });
          // Compare actual rendered text bounds (not full boxes) to reject
          // accidental overlap while allowing intentional image/shape layering.
          const textBoxes=layers.filter(l=>l.matches(".layer-text,.layer-chart,.layer-table")).map(l=>l.firstElementChild.getBoundingClientRect());
          const overlap=textBoxes.some((a,i)=>textBoxes.slice(i+1).some(b=>Math.min(a.right,b.right)-Math.max(a.left,b.left)>2&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>2));
          return outside||overlap?[index+1]:[];
        }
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
