// Exercise the stylesheets used by canvas.CSS(). Checking the host properties
// alone misses WebKit leaving the child's translate and scale unchanged.
// Run a specific engine with node scripts/browser/canvas.mjs webkit.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { chromium, firefox, webkit } from "playwright-core";

const css = (file) => readFileSync(new URL("../../surfui/" + file, import.meta.url), "utf8");
const styles = css("internal/host/host.css") + css("canvas/canvas.css");
const engines = { chromium, webkit, firefox };
const names = process.argv.slice(2);
if (!names.length) {
  names.push("chromium");
  for (const engine of [webkit, firefox]) {
    if (existsSync(engine.executablePath())) names.push(engine.name());
  }
}

for (const name of names) {
  const browser = await engines[name].launch();
  try {
    const page = await browser.newPage();
    await page.setContent(`<style>${styles}
      body { margin:0 }
      #item { position:absolute; left:40px; top:30px; width:20px; height:10px;
        translate:calc(var(--hotty-translate-x,0) * 1px) 0 }
    </style>
    <div data-hotty-canvas style="--canvas-zoom:1.5">
      <div class="canvas-world" style="--canvas-x:10;--canvas-y:5">
        <div class="canvas-tiles"><div id="item"></div></div>
      </div>
    </div>`);

    // Read layout at rest first. The bug occurs on a change after layout.
    const check = async (step, want) => {
      const r = await page.locator("#item").boundingBox();
      assert.deepEqual([r.x, r.y, r.width, r.height], want, name + " " + step);
    };
    const board = page.locator("[data-hotty-canvas]");
    await check("camera", [70, 50, 30, 15]);
    await board.evaluate((b) => {
      b.style.setProperty("--hotty-translate-x", "30");
      b.style.setProperty("--hotty-translate-y", "-10");
    });
    await check("pan", [100, 40, 30, 15]);
    await board.evaluate((b) => {
      b.style.setProperty("--hotty-origin-x", "60");
      b.style.setProperty("--hotty-origin-y", "50");
      b.style.setProperty("--hotty-scale", "2");
    });
    await check("pinch", [110, 40, 60, 30]);

    // The program commits the same camera as the host removes its feedback.
    await board.evaluate((b) => {
      b.style.cssText = "--canvas-zoom:3";
      b.querySelector(".canvas-world").style.cssText = "--canvas-x:-10;--canvas-y:-50";
    });
    await check("commit", [110, 40, 60, 30]);
    await page.locator("#item").evaluate((el) => el.style.setProperty("--hotty-translate-x", "5"));
    await check("independent child drag", [125, 40, 60, 30]);
    if (name === "chromium") await checkStyleWork(page, board);
    console.log("ok: canvas feedback in " + name);
  } finally {
    await browser.close();
  }
}

// Count elements in a style update, independent of CPU speed. In Chromium
// an ordinary inherited variable can invalidate the entire SVG drawing,
// even when reset on the direct child of the world.
async function checkStyleWork(page, board) {
  await page.locator(".canvas-tiles").evaluate((tiles) => {
    tiles.insertAdjacentHTML("beforeend", '<svg width="100" height="100">' +
      '<g><path d="M0 0 L10 10"/></g>'.repeat(500) + '</svg>');
    tiles.getBoundingClientRect();
  });
  const session = await page.context().newCDPSession(page);
  const counts = [];
  session.on("Tracing.dataCollected", ({ value }) => {
    for (const event of value) {
      if (event.name === "UpdateLayoutTree" && event.args.elementCount != null) {
        counts.push(event.args.elementCount);
      }
    }
  });
  const complete = new Promise((resolve) => session.once("Tracing.tracingComplete", resolve));
  await session.send("Tracing.start", { categories: "devtools.timeline", transferMode: "ReportEvents" });
  await board.evaluate((b) => {
    const item = b.querySelector("#item");
    for (let i = 1; i <= 8; i++) {
      b.style.setProperty("--hotty-translate-x", String(i), "important");
      b.style.setProperty("--hotty-translate-y", String(-i), "important");
      if (i > 4) {
        b.style.setProperty("--hotty-scale", String(1 + i / 10), "important");
        b.style.setProperty("--hotty-origin-x", "60", "important");
        b.style.setProperty("--hotty-origin-y", "50", "important");
      }
      item.getBoundingClientRect();
    }
  });
  await session.send("Tracing.end");
  await complete;
  await session.detach();
  assert.ok(counts.length >= 8, "missing Chromium style updates");
  assert.ok(Math.max(...counts) < 50, "canvas restyled the drawing: " + counts.join(", "));
}
