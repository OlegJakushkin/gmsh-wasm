import { chromium } from "playwright";

const url = process.argv[2] || "http://localhost:5173/";

const browser = await chromium.launch();
const page = await browser.newPage();
page.on("console", (msg) => console.log(`[browser] ${msg.type()}: ${msg.text()}`));
page.on("pageerror", (err) => console.error("[pageerror]", err.message));

await page.goto(url, { waitUntil: "networkidle", timeout: 120000 });
await page.waitForFunction(
  () => {
    const status = document.getElementById("status")?.textContent || "";
    return status.toLowerCase().includes("ready") || status.toLowerCase().includes("error") || status.toLowerCase().includes("failed");
  },
  { timeout: 120000 },
);

await page.locator("#generate").click();
await page.waitForFunction(
  () => {
    const status = document.getElementById("status")?.textContent || "";
    return status.includes("Mesh generated") || status.toLowerCase().includes("error") || status.toLowerCase().includes("failed");
  },
  { timeout: 180000 },
);

const status = await page.locator("#status").textContent();
const stats = await page.locator("#stats").innerText();
console.log("status:", status);
console.log("stats:", stats.replace(/\n/g, " | "));

await browser.close();
process.exit(status.includes("Mesh generated") ? 0 : 1);
