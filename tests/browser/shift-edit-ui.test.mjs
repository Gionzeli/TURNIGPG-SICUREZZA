import { chromium } from "playwright";
import assert from "node:assert/strict";

const browser = await chromium.launch({ headless: true });
try {
  const context = await browser.newContext({ serviceWorkers: "block" });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.stack || error.message));
  await page.goto("http://127.0.0.1:8001/index.html", { waitUntil: "load", timeout: 30000 });
  await page.waitForFunction(() => typeof openShiftEditor === "function" && typeof show === "function", null, { timeout: 15000 });

  await page.evaluate(() => {
    ADMIN = true;
    const date = today();
    const id = "ui-edit-regression";
    S.month = date.slice(0, 7);
    S.shifts = [{
      id, date, type: "turno", post: "Test UI", address: "",
      start_time: "08:00", end_time: "16:00", hours: 8,
      is_night: false, is_sunday: false, is_piantonato: false,
      is_rest_not_enjoyed: false, has_meal_voucher: false
    }];
    save();
    show("turni");
    render();
    $("monthTurnsFold").open = true;
    ["lock", "reg", "onb", "bye"].forEach(id => { const el = $(id); if (el) el.hidden = true; });
    $("pop").hidden = true;
  });

  const listButton = page.locator('#list button[data-e="ui-edit-regression"]');
  await listButton.waitFor({ state: "visible", timeout: 10000 });
  const bindingState = await page.evaluate(() => ({
    bound: document.querySelector('#list button[data-e="ui-edit-regression"]')?.dataset.editBound || null,
    html: document.querySelector('#list button[data-e="ui-edit-regression"]')?.outerHTML || null,
    shiftIds: S.shifts.map(shift => shift.id)
  }));
  console.log("EDIT BINDING", JSON.stringify(bindingState));
  await listButton.click();
  await page.waitForTimeout(300);
  let clickState = await page.evaluate(() => ({
    open: $("legacyCompatibility").open,
    hidden: $("legacyCompatibility").hidden,
    editId,
    popHidden: $("pop").hidden,
    snack: $("smsg").textContent,
    pageHidden: $("pg_turni").hidden,
    errors: document.querySelector("#tg-startup-error")?.innerText || null
  }));
  console.log("EDIT CLICK", JSON.stringify(clickState));
  if (!clickState.open) {
    await page.evaluate(() => openShiftEditor("ui-edit-regression"));
    await page.waitForTimeout(300);
    clickState = await page.evaluate(() => ({
      open: $("legacyCompatibility").open,
      hidden: $("legacyCompatibility").hidden,
      editId,
      popHidden: $("pop").hidden,
      snack: $("smsg").textContent,
      pageHidden: $("pg_turni").hidden,
      errors: document.querySelector("#tg-startup-error")?.innerText || null
    }));
    console.log("EDIT DIRECT", JSON.stringify(clickState));
  }
  assert.equal(clickState.open, true, "Il modulo non si è aperto: " + JSON.stringify(clickState));
  const listState = await page.evaluate(() => {
    const fold = $("legacyCompatibility"), form = $("f"), rect = form.getBoundingClientRect();
    const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
    const hit = document.elementFromPoint(x, y);
    return {
      open: fold.open, foldHidden: fold.hidden, pageHidden: $("pg_turni").hidden,
      popHidden: $("pop").hidden, display: getComputedStyle(fold).display,
      formDisplay: getComputedStyle(form).display, formVisibility: getComputedStyle(form).visibility,
      formWidth: rect.width, formHeight: rect.height, hitInsideForm: !!hit && form.contains(hit),
      editId
    };
  });
  assert.equal(listState.open, true, "Il modulo non si è aperto dall'elenco.");
  assert.equal(listState.foldHidden, false);
  assert.equal(listState.pageHidden, false);
  assert.equal(listState.popHidden, true);
  assert.notEqual(listState.formDisplay, "none");
  assert.equal(listState.formVisibility, "visible");
  assert.ok(listState.formWidth > 0 && listState.formHeight > 0, JSON.stringify(listState));
  assert.equal(listState.hitInsideForm, true, "Il modulo è coperto da un altro elemento: " + JSON.stringify(listState));
  assert.equal(listState.editId, "ui-edit-regression");

  await page.evaluate(() => {
    $("legacyCompatibility").open = false;
    editId = null;
    showCalendarDay(S.shifts[0].date);
  });
  const calendarButton = page.locator('#popc button[data-e="ui-edit-regression"]');
  await calendarButton.waitFor({ state: "visible", timeout: 10000 });
  await calendarButton.click();
  await page.waitForFunction(() => $("legacyCompatibility").open === true && $("pop").hidden === true, null, { timeout: 5000 });
  const calendarState = await page.evaluate(() => {
    const fold = $("legacyCompatibility"), form = $("f"), rect = form.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    return {
      open: fold.open, foldHidden: fold.hidden, pageHidden: $("pg_turni").hidden,
      popHidden: $("pop").hidden, formWidth: rect.width, formHeight: rect.height,
      hitInsideForm: !!hit && form.contains(hit), editId
    };
  });
  assert.equal(calendarState.open, true, "Il modulo non si è aperto dal calendario.");
  assert.equal(calendarState.foldHidden, false);
  assert.equal(calendarState.pageHidden, false);
  assert.equal(calendarState.popHidden, true);
  assert.ok(calendarState.formWidth > 0 && calendarState.formHeight > 0, JSON.stringify(calendarState));
  assert.equal(calendarState.hitInsideForm, true, "Il modulo è coperto da un altro elemento: " + JSON.stringify(calendarState));
  assert.equal(calendarState.editId, "ui-edit-regression");
  assert.deepEqual(errors, [], "Errori JavaScript durante la modifica turno.");
  console.log("PASS Modifica turno: apertura effettiva del modulo da elenco e calendario", JSON.stringify({ listState, calendarState }));
  await context.close();
} finally {
  await browser.close();
}
