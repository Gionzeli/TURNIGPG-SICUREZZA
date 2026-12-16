import test from "node:test";
import assert from "node:assert/strict";
import { buildImageOnlyPdf, paintOpaqueRedactionMasks, inspectJpegMetadata } from "../src/core/privacy/image-only-pdf.mjs";

const tinyJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0x00, 0x02, 0xff, 0xd9]);

test("builds a multi-page image-only PDF without text or document metadata objects", () => {
  const result = buildImageOnlyPdf([
    { jpegBytes: tinyJpeg, width: 100, height: 200 },
    { jpegBytes: tinyJpeg, width: 200, height: 100, pageWidthPoints: 150, pageHeightPoints: 75 }
  ]);
  assert.equal(result.pageCount, 2);
  assert.equal(result.textLayer, false);
  assert.equal(result.safeToShare, false);
  assert.equal(result.reviewRequired, true);
  assert.equal(result.metadataStatus, "not_verified");
  const source = new TextDecoder("latin1").decode(result.bytes);
  assert.match(source, /^%PDF-1\.4/);
  assert.match(source, /\/Subtype \/Image/);
  assert.match(source, /\/Count 2/);
  assert.match(source, /startxref/);
  assert.doesNotMatch(source, /\bBT\b|\bTj\b|\/Font|\/Metadata|\/AcroForm|\/EmbeddedFiles|\/JavaScript/);
});

test("rejects empty pages and malformed JPEG input", () => {
  assert.throws(() => buildImageOnlyPdf([]), /almeno una pagina/i);
  assert.throws(() => buildImageOnlyPdf([{ jpegBytes: new Uint8Array([1,2,3]), width: 10, height: 10 }]), /JPEG/i);
  assert.throws(() => buildImageOnlyPdf([{ jpegBytes: tinyJpeg, width: 0, height: 10 }]), /JPEG/i);
});

test("PDF assembly rejects metadata-bearing JPEGs even when called directly", () => {
  const exifJpeg = new Uint8Array([0xff,0xd8,0xff,0xe1,0x00,0x04,0x12,0x34,0xff,0xda,0x00,0x02,0xff,0xd9]);
  const commentJpeg = new Uint8Array([0xff,0xd8,0xff,0xfe,0x00,0x04,0x41,0x42,0xff,0xda,0x00,0x02,0xff,0xd9]);
  assert.throws(() => buildImageOnlyPdf([{ jpegBytes: exifJpeg, width: 10, height: 10 }]), /metadati/i);
  assert.throws(() => buildImageOnlyPdf([{ jpegBytes: commentJpeg, width: 10, height: 10 }]), /metadati/i);
});

test("paints opaque masks in page-pixel coordinates and reports applied count", () => {
  const calls = [];
  const context = {
    fillStyle: "",
    save() { calls.push(["save"]); },
    fillRect(...args) { calls.push(["fill", ...args]); },
    restore() { calls.push(["restore"]); }
  };
  const result = paintOpaqueRedactionMasks(context, [
    { bbox: { x0: 10.2, y0: 20.1, x1: 30.1, y1: 40.2 } },
    { x0: 50, y0: 60, x1: 80, y1: 90 }
  ], 100, 100);
  assert.equal(context.fillStyle, "#000000");
  assert.equal(result.appliedCount, 2);
  assert.deepEqual(calls, [
    ["save"], ["fill", 10, 20, 21, 21], ["fill", 50, 60, 30, 30], ["restore"]
  ]);
});

test("rejects empty or out-of-page masks instead of silently skipping them", () => {
  const context = { fillRect() {} };
  assert.throws(() => paintOpaqueRedactionMasks(context, [], 100, 100), /non validi/i);
  assert.deepEqual(paintOpaqueRedactionMasks(context, [], 100, 100, { allowEmpty: true }), {
    appliedCount: 0, coordinateSpace: "rendered-page-pixels"
  });
  assert.throws(() => paintOpaqueRedactionMasks(context, [{ x0: 90, y0: 10, x1: 110, y1: 20 }], 100, 100), /fuori/i);
});


test("JPEG metadata inspector allows JFIF but rejects EXIF/XMP/IPTC/comment markers", () => {
  const jfif = new Uint8Array([0xff,0xd8,0xff,0xe0,0x00,0x04,0x00,0x00,0xff,0xda,0x00,0x02,0xff,0xd9]);
  const exif = new Uint8Array([0xff,0xd8,0xff,0xe1,0x00,0x04,0x12,0x34,0xff,0xda,0x00,0x02,0xff,0xd9]);
  const iccPayload = [...new TextEncoder().encode("ICC_PROFILE\0"), 1, 1];
  const icc = new Uint8Array([0xff,0xd8,0xff,0xe2,0x00,0x10,...iccPayload,0xff,0xda,0x00,0x02,0xff,0xd9]);
  const clean = inspectJpegMetadata(jfif);
  assert.equal(clean.valid, true);
  assert.equal(clean.reachedScan, true);
  assert.equal(clean.metadataFree, true);
  const flagged = inspectJpegMetadata(exif);
  assert.equal(flagged.valid, true);
  assert.equal(flagged.metadataFree, false);
  assert.deepEqual(flagged.metadataMarkers, [0xe1]);
  const colorProfile = inspectJpegMetadata(icc);
  assert.equal(colorProfile.valid, true);
  assert.equal(colorProfile.metadataFree, true);
  assert.equal(inspectJpegMetadata(new Uint8Array([1,2,3])).valid, false);
  const metadataAfterScan = new Uint8Array([0xff,0xd8,0xff,0xda,0x00,0x02,0x11,0x22,0xff,0xe1,0x00,0x04,0x12,0x34,0xff,0xd9]);
  const late = inspectJpegMetadata(metadataAfterScan);
  assert.equal(late.valid, false);
  assert.equal(late.metadataFree, false);
  assert.deepEqual(late.metadataMarkers, [0xe1]);
  const trailingBytes = new Uint8Array([0xff,0xd8,0xff,0xda,0x00,0x02,0xff,0xd9,0x00]);
  assert.equal(inspectJpegMetadata(trailingBytes).valid, false);
  const truncatedScan = new Uint8Array([0xff,0xd8,0xff,0xda,0x00,0x02,0x11,0x22]);
  assert.equal(inspectJpegMetadata(truncatedScan).valid, false);
});
