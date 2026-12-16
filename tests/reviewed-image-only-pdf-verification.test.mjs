import test from "node:test";
import assert from "node:assert/strict";
import { verifyImageOnlyPdfDocument } from "../src/core/privacy/reviewed-image-only-pdf.mjs";

function documentFixture(overrides = {}) {
  const page = {
    getTextContent: async () => ({ items: [] }),
    getAnnotations: async () => [],
    cleanup() {}
  };
  return {
    numPages: 2,
    getMetadata: async () => ({ info: {}, metadata: null }),
    getAttachments: async () => null,
    getJavaScript: async () => null,
    getPage: async () => page,
    ...overrides
  };
}

test("reopens the PDF and confirms image-only structure without authorizing sharing", async () => {
  const result = await verifyImageOnlyPdfDocument(documentFixture(), 2);
  assert.equal(result.structuralCheck, "passed");
  assert.equal(result.extractableTextItems, 0);
  assert.equal(result.annotations, 0);
  assert.equal(result.documentMetadata, false);
  assert.equal(result.pixelPrivacyAudit, "required");
  assert.equal(result.safeToShare, false);
});

test("rejects a page with extractable text or annotations", async () => {
  const withText = documentFixture({
    getPage: async () => ({
      getTextContent: async () => ({ items: [{ str: "personal data" }] }),
      getAnnotations: async () => [],
      cleanup() {}
    })
  });
  await assert.rejects(() => verifyImageOnlyPdfDocument(withText, 2), /testo estraibile/i);

  const withAnnotation = documentFixture({
    getPage: async () => ({
      getTextContent: async () => ({ items: [] }),
      getAnnotations: async () => [{ subtype: "Widget" }],
      cleanup() {}
    })
  });
  await assert.rejects(() => verifyImageOnlyPdfDocument(withAnnotation, 2), /annotazioni/i);
});

test("rejects metadata, attachments, JavaScript, and page-count mismatch", async () => {
  await assert.rejects(() => verifyImageOnlyPdfDocument(documentFixture({
    getMetadata: async () => ({ info: { Author: "Private" }, metadata: null })
  }), 2), /metadati documento/i);

  await assert.rejects(() => verifyImageOnlyPdfDocument(documentFixture({
    getMetadata: async () => ({ info: {}, metadata: { getAll: () => ({}) } })
  }), 2), /metadati XMP/i);

  await assert.rejects(() => verifyImageOnlyPdfDocument(documentFixture({
    getAttachments: async () => ({ "private.txt": {} })
  }), 2), /allegati/i);

  await assert.rejects(() => verifyImageOnlyPdfDocument(documentFixture({
    getJavaScript: async () => ["app.alert('x')"]
  }), 2), /JavaScript/i);

  await assert.rejects(() => verifyImageOnlyPdfDocument(documentFixture(), 1), /Numero di pagine/i);
});
