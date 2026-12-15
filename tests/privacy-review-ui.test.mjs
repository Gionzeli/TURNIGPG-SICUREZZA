import test from "node:test";
import assert from "node:assert/strict";
import { mapPrivacyBoxToViewport, scaleNormalizedPrivacyMask, collectPrivacyCandidates } from "../src/core/privacy/privacy-review-ui.mjs";

test("maps privacy candidate boxes between page render scales", () => {
  assert.deepEqual(
    mapPrivacyBoxToViewport({x0:10,y0:20,x1:110,y1:220}, 200, 400, 400, 800),
    {x0:20,y0:40,x1:220,y1:440}
  );
  assert.equal(mapPrivacyBoxToViewport({x0:0,y0:0,x1:1,y1:1},0,10,20,20), null);
  assert.equal(mapPrivacyBoxToViewport({x0:2,y0:2,x1:1,y1:4},10,10,20,20), null);
});

test("collects valid page candidates and removes duplicate rectangles", () => {
  const review = {pages:[
    {pageNumber:1,candidates:[
      {category:"iban",bbox:{x0:1,y0:2,x1:20,y1:8}},
      {category:"iban",bbox:{x0:1,y0:2,x1:20,y1:8}},
      {category:"phone",bbox:null}
    ]},
    {pageNumber:2,candidates:[{category:"identity_value",bbox:{x0:4,y0:5,x1:30,y1:15}}]}
  ]};
  const items=collectPrivacyCandidates(review);
  assert.equal(items.length,2);
  assert.deepEqual(items.map(item=>item.pageNumber),[1,2]);
  assert.equal(items[0].category,"iban");
  assert.deepEqual(collectPrivacyCandidates(null),[]);
});


test("scales normalized manual masks to the raster viewport without accepting out-of-page boxes", () => {
  assert.deepEqual(scaleNormalizedPrivacyMask({x0:0.1,y0:0.2,x1:0.5,y1:0.6},1000,2000),{
    x0:100,y0:400,x1:500,y1:1200
  });
  assert.equal(scaleNormalizedPrivacyMask({x0:-0.1,y0:0,x1:0.5,y1:0.5},100,100),null);
  assert.equal(scaleNormalizedPrivacyMask({x0:0,y0:0,x1:1.2,y1:1},100,100),null);
});
