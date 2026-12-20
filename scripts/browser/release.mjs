// The page `hotty-surf build -wasm` writes, in Chromium: hello or panes, served
// as any static server serves it. The app shows, takes typing and a click,
// and draws them.
//
//   node scripts/browser/release.mjs <dist> [shot.png] [panes]
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";
import { surface, until } from "./lib.mjs";

const [dist, shot, example] = process.argv.slice(2);
const types = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".wasm": "application/wasm" };
const server = http.createServer((req, res) => {
  const name = decodeURIComponent(new URL(req.url, "http://x").pathname.slice(1)) || "index.html";
  const file = path.join(dist, path.normalize(name));
  if (!file.startsWith(path.resolve(dist)) || !fs.existsSync(file)) {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, { "Content-Type": types[path.extname(file)] ?? "text/plain" });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const url = `http://127.0.0.1:${server.address().port}/`;

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1000, height: 600 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(url);
  if (example === "panes") {
    await checkHistory(page);
  } else {
    const f = await surface(page, "Count: 0");
    await f.getByPlaceholder("1").click();
    await page.keyboard.type("3");
    await until(async () => (await f.getByPlaceholder("1").inputValue()) === "3", "the step typed");
    await f.getByRole("button", { name: "Add" }).click();
    await until(async () => (await f.getByText(/Count: 3/).count()) > 0, "the addition");
  }
  if (shot) await page.screenshot({ path: shot });
  if (errors.length) throw new Error("page errors: " + errors.join("; "));
  console.log(example === "panes" ? "ok: Shell, Back, Forward" : "ok: typed, clicked, drawn");
} finally {
  await browser.close();
  server.close();
}

async function checkHistory(page) {
  const box = await page.locator(".hotty-motion").first().boundingBox({ timeout: 15000 });
  const start = await page.evaluate(() => history.length);
  // Shell is the second row. Its $ date prompt lives in the VT buffer.
  await page.mouse.click(box.x + 62, box.y + 55);
  const at = (place, shell) => until(() => page.evaluate(([place, shell, length]) => {
    const { term, exits } = hottySurfPage;
    const live = term.buffer.active.getLine(4)?.translateToString(true).includes("$ date");
    return exits === 0 && history.length === length && history.state?.hottySurf === place && live === shell;
  }, [place, shell, start + 1]), "history and terminal at " + place);
  await at("shell", true);
  await page.goBack();
  await at("inbox", false);
  await page.goForward();
  await at("shell", true);
}
