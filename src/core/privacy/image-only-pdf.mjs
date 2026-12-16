/**
 * Experimental PDF image-only serializer for a future local redaction pipeline.
 * It does not identify PII, validate mask coverage, or authorize remote sharing.
 * JPEG input must already have been rendered from a page canvas after masks were
 * painted. Embedded JPEG metadata is not inspected here.
 */
const encoder = new TextEncoder();

function bytesOf(value) {
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  throw new TypeError("Dati JPEG non validi.");
}

function joinBytes(parts) {
  const size = parts.reduce((sum, part) => sum + part.length, 0);
  const output = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) {
    output.set(part, offset);
    offset += part.length;
  }
  return output;
}

function ascii(value) {
  return encoder.encode(value);
}

/**
 * Inspects JPEG markers both before and after the entropy-coded scan.
 * APP0 JFIF and recognized ICC/Adobe color markers are allowed; EXIF/XMP/IPTC,
 * comments, unexpected markers, multi-scan layouts, truncation and trailing
 * bytes are rejected. This is a conservative structural check, not a privacy
 * certificate for image pixels.
 */
export function inspectJpegMetadata(value) {
  let bytes;
  try { bytes = bytesOf(value); }
  catch { return { valid: false, reachedScan: false, metadataFree: false, metadataMarkers: [] }; }
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return { valid: false, reachedScan: false, metadataFree: false, metadataMarkers: [] };
  }
  const metadataMarkers = [];
  let offset = 2;
  while (offset < bytes.length) {
    if (bytes[offset] !== 0xff) return { valid: false, reachedScan: false, metadataFree: false, metadataMarkers };
    while (offset < bytes.length && bytes[offset] === 0xff) offset++;
    if (offset >= bytes.length) return { valid: false, reachedScan: false, metadataFree: false, metadataMarkers };
    const marker = bytes[offset++];
    if (marker === 0xd9) return { valid: false, reachedScan: false, metadataFree: false, metadataMarkers };
    if (marker === 0xda) {
      if (offset + 2 > bytes.length) return { valid: false, reachedScan: false, metadataFree: false, metadataMarkers };
      const segmentLength = (bytes[offset] << 8) | bytes[offset + 1];
      if (segmentLength < 2 || offset + segmentLength > bytes.length) {
        return { valid: false, reachedScan: false, metadataFree: false, metadataMarkers };
      }
      offset += segmentLength;
      while (offset < bytes.length) {
        if (bytes[offset++] !== 0xff) continue;
        while (offset < bytes.length && bytes[offset] === 0xff) offset++;
        if (offset >= bytes.length) return { valid: false, reachedScan: true, metadataFree: false, metadataMarkers };
        const scanMarker = bytes[offset++];
        if (scanMarker === 0x00 || (scanMarker >= 0xd0 && scanMarker <= 0xd7)) continue;
        if (scanMarker === 0xd9) {
          const exactEnd = offset === bytes.length;
          return { valid: exactEnd, reachedScan: true,
            metadataFree: metadataMarkers.length === 0 && exactEnd, metadataMarkers };
        }
        if ((scanMarker >= 0xe0 && scanMarker <= 0xef) || scanMarker === 0xfe) metadataMarkers.push(scanMarker);
        return { valid: false, reachedScan: true, metadataFree: false, metadataMarkers };
      }
      return { valid: false, reachedScan: true, metadataFree: false, metadataMarkers };
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (offset + 2 > bytes.length) return { valid: false, reachedScan: false, metadataFree: false, metadataMarkers };
    const segmentLength = (bytes[offset] << 8) | bytes[offset + 1];
    if (segmentLength < 2 || offset + segmentLength > bytes.length) {
      return { valid: false, reachedScan: false, metadataFree: false, metadataMarkers };
    }
    const payloadStart = offset + 2;
    const isIccColorProfile = marker === 0xe2 && segmentLength >= 14 &&
      String.fromCharCode(...bytes.subarray(payloadStart, payloadStart + 12)) === "ICC_PROFILE\\0";
    const isAdobeColorTransform = marker === 0xee && segmentLength >= 7 &&
      String.fromCharCode(...bytes.subarray(payloadStart, payloadStart + 5)) === "Adobe";
    if (((marker >= 0xe1 && marker <= 0xef) && !isIccColorProfile && !isAdobeColorTransform) || marker === 0xfe) {
      metadataMarkers.push(marker);
    }
    offset += segmentLength;
  }
  return { valid: false, reachedScan: false, metadataFree: false, metadataMarkers };
}
/**
 * Paints opaque black rectangles onto an already-rendered page canvas.
 * Coordinates are page-canvas pixels. This is only a drawing primitive:
 * callers must not treat a partial/automatic candidate list as complete.
 */
export function paintOpaqueRedactionMasks(context, masks, width, height, options = {}) {
  const w = Number(width), h = Number(height);
  if (!context || typeof context.fillRect !== "function" ||
      !Number.isFinite(w) || w <= 0 || !Number.isFinite(h) || h <= 0 ||
      !Array.isArray(masks) || (masks.length === 0 && options.allowEmpty !== true)) {
    throw new TypeError("Contesto, dimensioni o maschere di oscuramento non validi.");
  }
  const rectangles = [];
  for (const mask of masks) {
    const box = mask?.bbox || mask;
    const values = [box?.x0, box?.y0, box?.x1, box?.y1].map(Number);
    if (!values.every(Number.isFinite)) throw new TypeError("Maschera con coordinate non valide.");
    const [x0,y0,x1,y1] = values;
    if (x0 < 0 || y0 < 0 || x1 <= x0 || y1 <= y0 || x1 > w || y1 > h) {
      throw new RangeError("Maschera fuori dai limiti della pagina.");
    }
    rectangles.push({ x: Math.floor(x0), y: Math.floor(y0),
      width: Math.ceil(x1) - Math.floor(x0), height: Math.ceil(y1) - Math.floor(y0) });
  }
  context.save?.();
  context.fillStyle = "#000000";
  for (const rect of rectangles) context.fillRect(rect.x, rect.y, rect.width, rect.height);
  context.restore?.();
  return { appliedCount: rectangles.length, coordinateSpace: "rendered-page-pixels" };
}

/**
 * Renders one PDF.js page to a JPEG after painting explicit masks.
 * Masks must already be reviewed and use the rendered viewport pixel space.
 * This helper deliberately never returns a shareable/verified status.
 */
export async function renderPdfPageToMaskedJpeg(page, masks, options = {}) {
  if (!page || typeof page.getViewport !== "function" || typeof page.render !== "function" ||
      typeof document === "undefined" || typeof document.createElement !== "function") {
    throw new TypeError("Pagina PDF.js o ambiente canvas non disponibile.");
  }
  const scale = Number(options.scale ?? 1.7);
  const quality = Number(options.quality ?? 0.92);
  if (!Number.isFinite(scale) || scale <= 0 || scale > 5 ||
      !Number.isFinite(quality) || quality <= 0 || quality > 1) {
    throw new RangeError("Scala o qualità JPEG non valide.");
  }
  const viewport = page.getViewport({ scale });
  const width = Math.ceil(viewport.width), height = Math.ceil(viewport.height);
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0 ||
      width > 12000 || height > 12000 || width * height > 50000000) {
    throw new RangeError("Dimensioni pagina troppo grandi per la rasterizzazione protetta.");
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { alpha: false, willReadFrequently: true });
  if (!context) throw new Error("Canvas 2D non disponibile.");
  try {
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    await page.render({ canvasContext: context, viewport }).promise;
    const maskResult = paintOpaqueRedactionMasks(context, masks, width, height, { allowEmpty: options.allowEmptyMasks === true });
    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob(value => value ? resolve(value) : reject(new Error("Creazione JPEG della pagina non riuscita.")), "image/jpeg", quality);
    });
    const jpegBytes = new Uint8Array(await blob.arrayBuffer());
    if (jpegBytes.length < 4 || jpegBytes[0] !== 0xff || jpegBytes[1] !== 0xd8 ||
        jpegBytes[jpegBytes.length - 2] !== 0xff || jpegBytes[jpegBytes.length - 1] !== 0xd9) {
      throw new Error("Il browser non ha prodotto un JPEG valido.");
    }
    const jpegMetadata = inspectJpegMetadata(jpegBytes);
    if (!jpegMetadata.valid || !jpegMetadata.reachedScan || !jpegMetadata.metadataFree) {
      throw new Error("Il JPEG raster contiene metadati o marcatori non verificabili: " + JSON.stringify(jpegMetadata));
    }
    return {
      jpegBytes, width, height, rotation: Number(viewport.rotation || 0),
      maskCount: maskResult.appliedCount,
      coordinateSpace: "rendered-page-pixels",
      metadataStatus: "jpeg-metadata-markers-checked",
      safeToShare: false,
      reviewRequired: true
    };
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

/**
 * Wraps canvas-produced JPEG page images in a minimal PDF with no text objects,
 * AcroForm, attachments, JavaScript, or document Info/Metadata objects.
 * This is not a privacy certificate: image pixels can still contain PII.
 */
export function buildImageOnlyPdf(pages) {
  if (!Array.isArray(pages) || pages.length === 0) {
    throw new TypeError("Il PDF deve contenere almeno una pagina.");
  }
  const normalized = pages.map((page, index) => {
    const jpeg = bytesOf(page?.jpegBytes);
    const width = Number(page?.width), height = Number(page?.height);
    if (!Number.isInteger(width) || width <= 0 || !Number.isInteger(height) || height <= 0 ||
        jpeg.length < 4 || jpeg[0] !== 0xff || jpeg[1] !== 0xd8 ||
        jpeg[jpeg.length - 2] !== 0xff || jpeg[jpeg.length - 1] !== 0xd9) {
      throw new TypeError(`Pagina ${index + 1}: JPEG o dimensioni non validi.`);
    }
    const jpegMetadata = inspectJpegMetadata(jpeg);
    if (!jpegMetadata.valid || !jpegMetadata.reachedScan || !jpegMetadata.metadataFree) {
      throw new TypeError(`Pagina ${index + 1}: JPEG con metadati o struttura non verificabile.`);
    }
    const pageWidth = Number(page.pageWidthPoints ?? width * 0.75);
    const pageHeight = Number(page.pageHeightPoints ?? height * 0.75);
    if (!Number.isFinite(pageWidth) || pageWidth <= 0 ||
        !Number.isFinite(pageHeight) || pageHeight <= 0) {
      throw new TypeError(`Pagina ${index + 1}: dimensioni PDF non valide.`);
    }
    return { jpeg, width, height, pageWidth, pageHeight };
  });

  const objects = [];
  const kids = [];
  for (let i = 0; i < normalized.length; i++) {
    const page = normalized[i];
    const pageId = 3 + i * 3, contentId = pageId + 1, imageId = pageId + 2;
    kids.push(`${pageId} 0 R`);
    objects.push([pageId, ascii(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${page.pageWidth} ${page.pageHeight}] ` +
      `/Resources << /XObject << /Im0 ${imageId} 0 R >> >> /Contents ${contentId} 0 R >>`
    )]);
    const content = ascii(`q ${page.pageWidth} 0 0 ${page.pageHeight} 0 0 cm /Im0 Do Q`);
    objects.push([contentId, joinBytes([
      ascii(`<< /Length ${content.length} >>\nstream\n`), content, ascii("\nendstream")
    ])]);
    objects.push([imageId, joinBytes([
      ascii(`<< /Type /XObject /Subtype /Image /Width ${page.width} /Height ${page.height} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.jpeg.length} >>\nstream\n`),
      page.jpeg, ascii("\nendstream")
    ])]);
  }
  const allObjects = [
    [1, ascii("<< /Type /Catalog /Pages 2 0 R >>")],
    [2, ascii(`<< /Type /Pages /Count ${normalized.length} /Kids [${kids.join(" ")}] >>`)]
  ].concat(objects).sort((a,b) => a[0] - b[0]);

  const parts = [joinBytes([ascii("%PDF-1.4\n%"), new Uint8Array([0xe2,0xe3,0xcf,0xd3]), ascii("\n")])];
  const offsets = [0];
  let length = parts[0].length;
  for (const [id, body] of allObjects) {
    offsets[id] = length;
    const objectBytes = joinBytes([ascii(`${id} 0 obj\n`), body, ascii("\nendobj\n")]);
    parts.push(objectBytes);
    length += objectBytes.length;
  }
  const xrefOffset = length;
  const xref = [`xref\n0 ${allObjects.length + 1}\n`, "0000000000 65535 f \n"];
  for (let id = 1; id <= allObjects.length; id++) {
    xref.push(`${String(offsets[id]).padStart(10,"0")} 00000 n \n`);
  }
  xref.push(`trailer\n<< /Size ${allObjects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`);
  parts.push(ascii(xref.join("")));
  return {
    bytes: joinBytes(parts),
    pageCount: normalized.length,
    textLayer: false,
    metadataStatus: "not_verified",
    safeToShare: false,
    reviewRequired: true
  };
}
