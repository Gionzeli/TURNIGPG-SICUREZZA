import test from "node:test";
import assert from "node:assert/strict";
import { privacyTargetCoveredByMask } from "../src/core/privacy/privacy-review-ui.mjs";

test("privacy candidate is covered only when manual black mask covers the entire candidate rectangle",()=>{
  const qr={x0:.2,y0:.2,x1:.4,y1:.4};
  assert.equal(privacyTargetCoveredByMask(qr,[{x0:.19,y0:.19,x1:.41,y1:.41}],1),true);
  assert.equal(privacyTargetCoveredByMask(qr,[{x0:.2,y0:.2,x1:.3,y1:.4}],1),false);
  assert.equal(privacyTargetCoveredByMask(qr,[],.9),false);
  assert.equal(privacyTargetCoveredByMask(qr,[{x0:.2,y0:.2,x1:.4,y1:.4}],1),true);\n  assert.equal(privacyTargetCoveredByMask(qr,[{x0:.2,y0:.2,x1:.399,y1:.4}],1),false);
});

test("invalid targets and invalid thresholds fail closed",()=>{
  assert.equal(privacyTargetCoveredByMask(null,[{x0:0,y0:0,x1:1,y1:1}]),false);
  assert.equal(privacyTargetCoveredByMask({x0:0,y0:0,x1:1,y1:1},[],0),false);
  assert.equal(privacyTargetCoveredByMask({x0:0,y0:0,x1:1,y1:1},[{x0:0,y0:0,x1:1,y1:1}],1.1),false);
});
