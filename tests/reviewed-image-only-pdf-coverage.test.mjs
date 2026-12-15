import test from "node:test";
import assert from "node:assert/strict";
import { validatePrivacyTargetCoverage } from "../src/core/privacy/reviewed-image-only-pdf.mjs";

const target = { x0: 0.2, y0: 0.2, x1: 0.4, y1: 0.4 };

test("requires every automatic privacy target to be fully covered on its own page", () => {
  const targets = [{ pageNumber: 1, targets: [target] }, { pageNumber: 2, targets: [] }];
  const masks = [{ pageNumber: 1, masks: [{ x0: 0.19, y0: 0.19, x1: 0.41, y1: 0.41 }] }];
  assert.equal(validatePrivacyTargetCoverage(targets, masks, 1.0, 2), true);
  assert.equal(validatePrivacyTargetCoverage(targets, [{ pageNumber: 1, masks: [] }], 1.0, 2), false);
});

test("rejects partial, misplaced, malformed, or missing target coverage", () => {
  const targets = [{ pageNumber: 1, targets: [target] }];
  assert.equal(validatePrivacyTargetCoverage(targets, [{ pageNumber: 1, masks: [{ x0: 0.2, y0: 0.2, x1: 0.3, y1: 0.4 }] }], 1.0, 1), false);
  assert.equal(validatePrivacyTargetCoverage(targets, [{ pageNumber: 2, masks: [{ x0: 0.19, y0: 0.19, x1: 0.41, y1: 0.41 }] }], 1.0, 1), false);
  assert.equal(validatePrivacyTargetCoverage([{ pageNumber: 1, targets: [{ x0: 0, y0: 0, x1: 2, y1: 1 }] }], [{ pageNumber: 1, masks: [] }], 1.0, 1), false);
  assert.equal(validatePrivacyTargetCoverage(null, [], 1.0, 1), false);
});

test("accepts pages with no detected candidates but rejects invalid masks when used", () => {
  assert.equal(validatePrivacyTargetCoverage([{ pageNumber: 1, targets: [] }], [], 1.0, 1), true);
  assert.equal(validatePrivacyTargetCoverage([{ pageNumber: 1, targets: [target] }], [{ pageNumber: 1, masks: [{ x0: -0.1, y0: 0.1, x1: 0.5, y1: 0.5 }] }], 1.0, 1), false);
});
