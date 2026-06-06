import { chromium } from "playwright";

const url = process.argv[2] || "http://localhost:5173/";
const femMode = process.argv.includes("--fem");

const browser = await chromium.launch();
const page = await browser.newPage();
page.setDefaultTimeout(300000);
page.on("console", (msg) => console.log(`[browser] ${msg.type()}: ${msg.text()}`));
page.on("pageerror", (err) => console.error("[pageerror]", err.message));

await page.goto(url, { waitUntil: "networkidle", timeout: 120000 });
await page.waitForFunction(
  () => {
    const status = document.getElementById("status")?.textContent || "";
    return status.toLowerCase().includes("ready") || status.toLowerCase().includes("error") || status.toLowerCase().includes("failed");
  },
  null,
  { timeout: 120000 },
);

if (femMode) {
  await page.locator("#geometry").selectOption("blockCylHoleFem3d");
  await page.waitForTimeout(200);
}

await page.locator("#generate").click();

const meshTimeout = femMode ? 300000 : 180000;
await page.waitForFunction(
  (wantFem) => {
    const status = document.getElementById("status")?.textContent || "";
    const lower = status.toLowerCase();
    if (lower.includes("error") || lower.includes("failed")) return true;
    if (wantFem) return status.includes("FEM finished");
    return status.includes("Mesh generated");
  },
  femMode,
  { timeout: meshTimeout },
);
const status = await page.locator("#status").textContent();
const stats = await page.locator("#stats").innerText();
const femStats = femMode ? await page.locator("#fem-stats").innerText() : "";

console.log("status:", status);
console.log("stats:", stats.replace(/\n/g, " | "));
if (femMode) console.log("fem-stats:", femStats.replace(/\n/g, " | "));

await browser.close();

const ok = femMode
  ? status.includes("FEM finished")
  : status.includes("Mesh generated");
process.exit(ok ? 0 : 1);
