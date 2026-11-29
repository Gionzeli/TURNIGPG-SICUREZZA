import { chromium } from "playwright";
import assert from "node:assert/strict";
import { buildHistoryCsv } from "../../src/ui/history-csv-export.js";
import { runFirebaseAuthAdapterTests } from "./firebase-auth-adapter.test.js";
import { runFirebaseLifecycleTests } from "./firebase-lifecycle.test.js";
import { runFirebaseAuthRenewalTests } from "./firebase-auth-renewal.test.js";
import { runLocalAIEnabledIntegration } from "./local-ai-enabled-integration.mjs";
import { runLegacyRestoreHarnessTests } from "./legacy-restore-harness-model.test.mjs";
import { runLegacyRestoreAdapterTests } from "./legacy-restore-adapter.test.mjs";

const restoreHarnessCount = await runLegacyRestoreHarnessTests();
console.log(`PASS — ${restoreHarnessCount} test modello restore isolato (contract only)`);
const restoreAdapterCount = runLegacyRestoreAdapterTests();
console.log(`PASS — ${restoreAdapterCount} test adapter restore reale (read-only)`);

const firebaseAdapterTestCount = await runFirebaseAuthAdapterTests();
console.log(`PASS — ${firebaseAdapterTestCount} test adapter Firebase sintetici`);
const firebaseLifecycleTestCount = await runFirebaseLifecycleTests();
console.log(`PASS — ${firebaseLifecycleTestCount} test lifecycle Firebase sintetici`);
const firebaseRenewalTestCount = await runFirebaseAuthRenewalTests();
console.log(`PASS — ${firebaseRenewalTestCount} test rinnovo Firebase sintetici`);
const localAIIntegrationCount = await runLocalAIEnabledIntegration();
console.log(`PASS — ${localAIIntegrationCount} test integrazione AI offline sintetica`);

const csvSafetyCases = [
  ["=1+1", "\"'=1+1\""],
  ["+SUM(A1:A2)", "\"'+SUM(A1:A2)\""],
  ["-1+2", "\"'-1+2\""],
  ["@SUM(A1)", "\"'@SUM(A1)\""],
  ["\tformula", "\"'\tformula\""],
  ["\rformula", "\"'\rformula\""],
  ["\nformula", "\"'\nformula\""],
  ['test "quote"', '"test ""quote"""']
];
for (const [input, expected] of csvSafetyCases) {
  assert.equal(buildHistoryCsv([{ date: input, type: "turno", action: "create", description: "x", revision: 1 }]).split("\r\n")[1].split(",")[0], expected);
}
