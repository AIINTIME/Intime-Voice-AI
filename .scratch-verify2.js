const { chromium } = require("playwright");
const path = require("path");
const outDir = "C:\\Users\\INTIME~1\\AppData\\Local\\Temp\\claude\\c--Users-INTIME-IT-Desktop-Intime-Voice-AI\\cadda516-57ff-4670-be7f-75eeec30d6fc\\scratchpad";

(async () => {
  const browser = await chromium.launch({ args: ["--no-sandbox"] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1400 } });
  await page.goto("http://localhost:3000", { waitUntil: "networkidle" });
  await page.getByText("Everything VoiceOps gives you out of the box").scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);

  const spotlightH = await page.locator(".col-span-5 > div").first().evaluate((el) => el.getBoundingClientRect().height);
  const listH = await page.locator(".col-span-7").first().evaluate((el) => el.getBoundingClientRect().height);
  console.log("spotlight height:", spotlightH, "list height:", listH);

  await page.screenshot({ path: path.join(outDir, "shot-5-equal-height.png"), fullPage: false });
  await browser.close();
})();
