import { test, expect } from "@playwright/test";

test("runs real in-browser OCR on synthetic text image", async ({ page }) => {
  const browserErrors = [];
  page.on("pageerror", error => browserErrors.push("PAGE: " + error.message));
  page.on("console", message => {
    if (message.type() === "error") browserErrors.push("CONSOLE: " + message.text());
  });
  page.on("requestfailed", request => browserErrors.push("REQUEST: " + request.url() + " — " + request.failure()?.errorText));
  await page.goto("http://127.0.0.1:5173");
  const pngBase64 = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 1400;
    canvas.height = 320;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#111";
    ctx.font = "bold 100px Arial";
    ctx.textBaseline = "middle";
    ctx.fillText("TURNI GPG 12345", 60, 160);
    return canvas.toDataURL("image/png").split(",")[1];
  });
  await page.locator("#file").setInputFiles({
    name: "synthetic-ocr.png",
    mimeType: "image/png",
    buffer: Buffer.from(pngBase64, "base64")
  });
  try {
    await expect(page.locator("#run")).toBeEnabled({ timeout: 30_000 });
  } catch {
    throw new Error("Pulsante OCR rimasto disabilitato. Stato: " +
      await page.locator("#status").textContent() + "\\n" + browserErrors.join("\\n"));
  }
  await page.locator("#run").click();
  await expect(page.locator("#status")).toContainText("Completato", { timeout: 280_000 });
  const recognized = await page.locator("#output").textContent();
  expect(recognized).toMatch(/TURNI/i);
  expect(recognized).toMatch(/12345/);
});
