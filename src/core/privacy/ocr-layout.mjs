/**
 * Normalizza le parole restituite da Tesseract.js senza alterare il testo OCR.
 * Le coordinate sono espresse nel sistema pixel dell'immagine passata a Tesseract.
 * Non identifica PII e non autorizza da solo alcuna redazione o invio remoto.
 */
export function normalizeOcrWords(words, imageWidth, imageHeight) {
  const width = Number(imageWidth);
  const height = Number(imageHeight);
  if (!Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0) {
    throw new TypeError("Dimensioni immagine OCR non valide.");
  }
  if (!Array.isArray(words)) return [];
  return words.flatMap((word) => {
    const text = String(word?.text ?? "").trim();
    const confidence = Number(word?.confidence);
    const box = word?.bbox || {};
    const x0 = Number(box.x0), y0 = Number(box.y0);
    const x1 = Number(box.x1), y1 = Number(box.y1);
    if (!text || ![x0,y0,x1,y1].every(Number.isFinite)) return [];
    if (x1 <= x0 || y1 <= y0) return [];
    if (x0 < 0 || y0 < 0 || x1 > width || y1 > height) return [];
    return [{
      text,
      confidence: Number.isFinite(confidence) ? Math.max(0, Math.min(100, confidence)) : null,
      bbox: { x0, y0, x1, y1 }
    }];
  });
}

/**
 * Controllo strutturale minimo: non certifica che tutte le parole siano state
 * riconosciute né che le aree sensibili siano state individuate.
 */
export function validateOcrLayout(layout, imageWidth, imageHeight) {
  const width = Number(imageWidth), height = Number(imageHeight);
  if (!Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0) return false;
  if (!Array.isArray(layout) || layout.length === 0) return false;
  return layout.every((item) => {
    const b = item?.bbox;
    return typeof item?.text === "string" && item.text.length > 0 &&
      b && [b.x0,b.y0,b.x1,b.y1].every(Number.isFinite) &&
      b.x0 >= 0 && b.y0 >= 0 && b.x1 > b.x0 && b.y1 > b.y0 &&
      b.x1 <= width && b.y1 <= height;
  });
}

/**
 * Proietta un rettangolo in pixel nel sistema normalizzato della pagina (0..1).
 * Mantiene anche le coordinate originali: la proiezione non sostituisce la
 * geometria sorgente e non è una redazione.
 */
export function normalizeOcrBox(box, imageWidth, imageHeight) {
  const width = Number(imageWidth), height = Number(imageHeight);
  if (!Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0) return null;
  const x0=Number(box?.x0), y0=Number(box?.y0), x1=Number(box?.x1), y1=Number(box?.y1);
  if (![x0,y0,x1,y1].every(Number.isFinite) || x0<0 || y0<0 || x1<=x0 || y1<=y0 || x1>width || y1>height) return null;
  return { x0:x0/width, y0:y0/height, x1:x1/width, y1:y1/height };
}

/** Aggiunge coordinate normalizzate alle parole OCR senza alterare bbox in pixel. */
export function addNormalizedOcrCoordinates(words, imageWidth, imageHeight) {
  if (!Array.isArray(words)) return [];
  return words.flatMap(word => {
    const normalized = normalizeOcrBox(word?.bbox, imageWidth, imageHeight);
    return normalized ? [{ ...word, normalized }] : [];
  });
}


/**
 * Estrae rettangoli di testo dai TextItem PDF.js.
 * Le coordinate vengono proiettate attraverso il viewport PDF.js, quindi
 * includono rotazione e scala. Sono rettangoli di span, NON bounding box
 * per singola parola: non usarli come redazione automatica precisa.
 */
export function normalizePdfTextItems(items, viewport, pageNumber = 1) {
  const width = Number(viewport?.width), height = Number(viewport?.height);
  if (!Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0 ||
      typeof viewport?.convertToViewportPoint !== "function" || !Array.isArray(items)) return null;
  const spans = [];
  for (const item of items) {
    const text = String(item?.str || "").trim();
    const transform = item?.transform;
    const itemWidth = Number(item?.width), itemHeight = Number(item?.height);
    if (!text || !Array.isArray(transform) || transform.length < 6 ||
        ![transform[0],transform[1],transform[2],transform[3],transform[4],transform[5],itemWidth,itemHeight].every(Number.isFinite) ||
        itemWidth <= 0 || itemHeight <= 0) continue;
    const [a,b,c,d,e,f] = transform;
    const inlineLength = Math.hypot(a,b), crossLength = Math.hypot(c,d);
    if (!inlineLength || !crossLength) continue;
    // PDF.js TextItem.width/height descrivono le dimensioni dello span;
    // la matrice fornisce gli assi. Normalizziamo gli assi prima di applicare
    // larghezza/altezza per non moltiplicare due volte la scala del font.
    const ux = a / inlineLength, uy = b / inlineLength;
    const vx = c / crossLength, vy = d / crossLength;
    const corners = [
      viewport.convertToViewportPoint(e, f),
      viewport.convertToViewportPoint(e + ux * itemWidth, f + uy * itemWidth),
      viewport.convertToViewportPoint(e + vx * itemHeight, f + vy * itemHeight),
      viewport.convertToViewportPoint(e + ux * itemWidth + vx * itemHeight, f + uy * itemWidth + vy * itemHeight)
    ];
    if (corners.some(point => !Array.isArray(point) || point.length < 2 || !point.every(Number.isFinite))) continue;
    const xs = corners.map(point => point[0]), ys = corners.map(point => point[1]);
    const bbox = {
      x0: Math.max(0, Math.min(...xs)), y0: Math.max(0, Math.min(...ys)),
      x1: Math.min(width, Math.max(...xs)), y1: Math.min(height, Math.max(...ys))
    };
    if (bbox.x1 <= bbox.x0 || bbox.y1 <= bbox.y0) continue;
    spans.push({
      text,
      bbox,
      normalized: {
        x0: bbox.x0 / width, y0: bbox.y0 / height,
        x1: bbox.x1 / width, y1: bbox.y1 / height
      }
    });
  }
  if (!spans.length) return null;
  return {
    pageNumber,
    coordinateSpace: "pdfjs-viewport-pixels",
    normalizedCoordinateSpace: "page-fraction-0-to-1",
    width, height,
    rotation: Number(viewport.rotation || 0),
    spans
  };
}


const PII_PATTERNS = [
  ["fiscal_code", /\b[A-Z]{6}\d{2}[A-EHLMPR-T]\d{2}[A-Z][0-9A-Z]{3}[A-Z]\b/gi],
  ["iban", /\bIT\s?\d{2}\s?[A-Z]\s?(?:\d\s?){22}\b/gi],
  ["email", /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi],
  ["phone", /(?<!\d)(?:\+?39[ .-]?)?(?:\d[ .-]?){8,12}(?!\d)/g]
];

/**
 * Builds a page-by-page privacy review from native PDF spans and OCR words.
 * Candidate association is intentionally conservative: a label and its nearest
 * right-hand value on the same baseline are both flagged. It never certifies
 * completeness or shareability.
 */
export function buildPrivacyReview({ pdfTextLayoutPages = [], ocrLayoutPages = [], pageCount = 0 } = {}) {
  const sources = [
    ...(Array.isArray(pdfTextLayoutPages) ? pdfTextLayoutPages.map(page => ({ page, source: "pdf-text" })) : []),
    ...(Array.isArray(ocrLayoutPages) ? ocrLayoutPages.map(page => ({ page, source: "ocr" })) : [])
  ];
  const grouped = new Map();
  for (const { page, source } of sources) {
    const pageNumber = Number(page?.pageNumber || 1);
    if (!Number.isInteger(pageNumber) || pageNumber < 1) continue;
    if (!grouped.has(pageNumber)) grouped.set(pageNumber, {
      pageNumber, sources: [], layouts: [], candidates: [],
      reviewRequired: true, safeToShare: false, hasGeometry: false
    });
    const target = grouped.get(pageNumber);
    const spans = Array.isArray(page?.spans) ? page.spans : Array.isArray(page?.words) ? page.words : [];
    const base = detectPiiCandidates(spans, pageNumber);
    const candidates = [...base.candidates];
    const labelPattern = /\b(?:cognome|nome|nominativo|intestatario|dipendente|matricola|residenza|indirizzo|domicilio|via|viale|piazza|telefono|cellulare|email|e-mail|iban|cod(?:ice)?\s*fiscale|cod\.\s*fisc\.?|cf|conto\s+corrente|numero\s+conto|coordinate\s+bancarie|partita\s+iva|p\.?\s?iva|codice\s+cliente|numero\s+cliente|\bcap\b|data\s+di\s+nascita|luogo\s+di\s+nascita|nato\s+a|nata\s+a|documento\s+(?:di\s+)?identita|carta\s+d.identita|passaporto|patente|targa|firma|timbro)\b|\bc\/c\b/i;
    const validLabelBox = item => item?.bbox &&
      [item.bbox.x0,item.bbox.y0,item.bbox.x1,item.bbox.y1].every(Number.isFinite) &&
      item.bbox.x1 > item.bbox.x0 && item.bbox.y1 > item.bbox.y0;
    const labelOnly = spans.filter(item => labelPattern.test(String(item?.text || "")) && !/[0-9,]/.test(String(item?.text || "")) && validLabelBox(item));
    // Alcuni PDF/OCR dividono le etichette su più parole ("Codice" + "Fiscale",
    // "Cognome" + "e" + "Nome"). Ricomponiamo soltanto brevi sequenze sulla
    // stessa riga e ne conserviamo il rettangolo complessivo per la revisione.
    const positionedLabels = spans.filter(validLabelBox).slice().sort((a,b) =>
      ((a.bbox.y0+a.bbox.y1)-(b.bbox.y0+b.bbox.y1)) || a.bbox.x0-b.bbox.x0);
    for (let i=0;i<positionedLabels.length;i++) {
      const run=[positionedLabels[i]];
      for (let j=i+1;j<positionedLabels.length && run.length<5;j++) {
        const previous=run[run.length-1], next=positionedLabels[j];
        const height=Math.max(previous.bbox.y1-previous.bbox.y0,next.bbox.y1-next.bbox.y0);
        const sameLine=Math.abs((next.bbox.y0+next.bbox.y1-previous.bbox.y0-previous.bbox.y1)/2)<=Math.max(3,height*0.55);
        const gap=next.bbox.x0-previous.bbox.x1;
        if(!sameLine || gap<0 || gap>Math.max(24,height*1.8)) break;
        run.push(next);
        if(run.length<2) continue;
        const text=run.map(item=>String(item.text||"").trim()).join(" ");
        if(!labelPattern.test(text)) continue;
        const bbox={
          x0:Math.min(...run.map(item=>item.bbox.x0)),
          y0:Math.min(...run.map(item=>item.bbox.y0)),
          x1:Math.max(...run.map(item=>item.bbox.x1)),
          y1:Math.max(...run.map(item=>item.bbox.y1))
        };
        if(!labelOnly.some(item=>item.bbox.x0===bbox.x0 && item.bbox.y0===bbox.y0 &&
          item.bbox.x1===bbox.x1 && item.bbox.y1===bbox.y1)) labelOnly.push({text,bbox,combinedLabel:true});
      }
    }
    for (const label of labelOnly) {
      const labelText = String(label.text || "");
      const box = label.bbox;
      const labelCenter = (box.y0 + box.y1) / 2;
      const labelHeight = box.y1 - box.y0;
      // Non associare mai il valore di un campo successivo all'etichetta
      // precedente: il limite è la prima etichetta distinta sulla stessa riga.
      const nextLabel = labelOnly
        .filter(other => other !== label && other?.bbox &&
          !(other.bbox.x0 === box.x0 && other.bbox.y0 === box.y0 &&
            other.bbox.x1 === box.x1 && other.bbox.y1 === box.y1) &&
          other.bbox.x0 >= box.x1 &&
          Math.abs(((other.bbox.y0 + other.bbox.y1) / 2) - labelCenter) <= Math.max(4, labelHeight * 0.65))
        .sort((a,b) => a.bbox.x0 - b.bbox.x0)[0];
      const rightBoundary = nextLabel ? nextLabel.bbox.x0 : Infinity;
      const rightNeighbors = spans
        .filter(item => item !== label && item?.bbox &&
          [item.bbox.x0,item.bbox.y0,item.bbox.x1,item.bbox.y1].every(Number.isFinite) &&
          !labelOnly.some(candidate => candidate.bbox.x0 === item.bbox.x0 && candidate.bbox.y0 === item.bbox.y0 && candidate.bbox.x1 === item.bbox.x1 && candidate.bbox.y1 === item.bbox.y1) &&
          item.bbox.x0 >= box.x1 && item.bbox.x0 < rightBoundary &&
          item.bbox.x0 - box.x1 <= Math.max(240, labelHeight * 18) &&
          Math.abs(((item.bbox.y0 + item.bbox.y1) / 2) - labelCenter) <= Math.max(4, labelHeight * 0.65))
        .sort((a,b) => a.bbox.x0 - b.bbox.x0);
      const neighbors = rightNeighbors.length ? rightNeighbors.slice(0, 5) : spans
        .filter(item => item !== label && item?.bbox &&
          [item.bbox.x0,item.bbox.y0,item.bbox.x1,item.bbox.y1].every(Number.isFinite) &&
          !labelOnly.some(candidate => candidate.bbox.x0 === item.bbox.x0 && candidate.bbox.y0 === item.bbox.y0 && candidate.bbox.x1 === item.bbox.x1 && candidate.bbox.y1 === item.bbox.y1) &&
          item.bbox.y0 >= box.y1 && item.bbox.y0 - box.y1 <= Math.max(32, labelHeight * 2.2) &&
          item.bbox.x1 >= box.x0 && item.bbox.x0 <= box.x1)
        .sort((a,b) => a.bbox.y0 - b.bbox.y0).slice(0, 5);
      const isEmployeeId = /(?:matricola|codice\s+dipendente)/i.test(labelText);
      const category = isEmployeeId ? "employee_id_value" :
        /(?:residenza|indirizzo|domicilio|via|viale|piazza|\bcap\b)/i.test(labelText) ? "address_value" :
        /(?:cod(?:ice)?\s*fiscale|cod\.\s*fisc|\bcf\b)/i.test(labelText) ? "fiscal_code" :
        /iban/i.test(labelText) ? "iban" :
        /(?:partita\s+iva|p\.?\s?iva)/i.test(labelText) ? "tax_identifier_value" :
        /(?:\bc\/c\b|conto\s+corrente|numero\s+conto|coordinate\s+bancarie)/i.test(labelText) ? "bank_account_value" :
        /(?:email|e-mail)/i.test(labelText) ? "email" :
         /(?:telefono|cellulare)/i.test(labelText) ? "phone" : /(?:firma|timbro)/i.test(labelText) ? "signature_label" : "identity_value";
      for (const neighbor of neighbors) {
        candidates.push({ category, bbox: { ...neighbor.bbox }, geometryAvailable: true, associatedWithLabel: true });
      }
    }
    const coordinateSpace = page?.coordinateSpace || page?.normalizedCoordinateSpace || "unknown";
    target.sources.push(source);
    target.layouts.push({
      source, coordinateSpace,
      width: Number(page?.width || page?.imageWidth || 0) || null,
      height: Number(page?.height || page?.imageHeight || 0) || null,
      hasGeometry: spans.some(item => item?.bbox &&
        [item.bbox.x0,item.bbox.y0,item.bbox.x1,item.bbox.y1].every(Number.isFinite) &&
        item.bbox.x1 > item.bbox.x0 && item.bbox.y1 > item.bbox.y0)
    });
    target.hasGeometry = target.hasGeometry || target.layouts[target.layouts.length - 1].hasGeometry;
    target.candidates.push(...candidates.map(candidate => ({ ...candidate, source })));
  }
  const inferredCount = Math.max(0, ...grouped.keys());
  const expectedCount = Number.isInteger(Number(pageCount)) && Number(pageCount) > 0
    ? Number(pageCount) : inferredCount;
  const pages = [];
  for (let number = 1; number <= expectedCount; number++) {
    pages.push(grouped.get(number) || {
      pageNumber: number, sources: [], layouts: [], candidates: [],
      reviewRequired: true, safeToShare: false, hasGeometry: false,
      status: "no-readable-layout"
    });
  }
  for (const [number, page] of grouped) {
    if (number > expectedCount) pages.push(page);
  }
  const missingPageNumbers = pages.filter(page => !page.hasGeometry).map(page => page.pageNumber);
  return {
    pages,
    pageCount: expectedCount,
    layoutCount: sources.length,
    missingPageNumbers,
    reviewRequired: true,
    safeToShare: false,
    completenessVerified: false,
    metadataStatus: "not_verified"
  };
}

/**
 * Individua solo candidati PII espliciti in blocchi testuali con geometria.
 * Non è un sistema completo di redazione: nomi, firme, indirizzi, matricole,
 * QR/barcode e metadati richiedono ulteriori controlli. safeToShare resta false.
 */
export function detectPiiCandidates(spans, pageNumber = 1) {
  if (!Array.isArray(spans)) return { pageNumber, candidates: [], reviewRequired: true, safeToShare: false };
  const candidates = [];
  const patterns = PII_PATTERNS;
  const addMatches = (text, box, geometryAvailable) => {
    const compact = String(text || "").replace(/\s+/g, "");
    for (const [category, pattern] of patterns) {
      pattern.lastIndex = 0;
      const match = pattern.test(text) || (category === "fiscal_code" && pattern.test(compact));
      if (match) candidates.push({
        category,
        bbox: geometryAvailable ? { ...box } : null,
        geometryAvailable
      });
    }
  };
  const validBox = box => box && [box.x0,box.y0,box.x1,box.y1].every(Number.isFinite) &&
    box.x0 >= 0 && box.y0 >= 0 && box.x1 > box.x0 && box.y1 > box.y0;
  for (const span of spans) {
    const text = String(span?.text || "");
    if (!text.trim()) continue;
    const box = span?.bbox;
    const valid = validBox(box);
    addMatches(text, box, !!valid);
    const alreadyContainsIdentifier = patterns.some(([category,pattern]) => {
      pattern.lastIndex = 0;
      return pattern.test(text) || (category === "fiscal_code" && pattern.test(text.replace(/\s+/g,"")));
    });
    if (!alreadyContainsIdentifier && /\b(?:firma(?:\s+(?:del\s+)?dipendente)?|timbro|cognome|nome|nominativo|intestatario|dipendente|matricola|residenza|indirizzo|domicilio|via|viale|piazza|telefono|cellulare|email|e-mail|iban|cod(?:ice)?\s*fiscale|cod\.\s*fisc\.?|cf|conto\s+corrente|numero\s+conto|coordinate\s+bancarie|partita\s+iva|p\.?\s?iva|codice\s+cliente|numero\s+cliente|\bcap\b|data\s+di\s+nascita|luogo\s+di\s+nascita|nato\s+a|nata\s+a|documento\s+(?:di\s+)?identita|carta\s+d.identita|passaporto|patente|targa)\b|\bc\/c\b/i.test(text)) {
      const category = /\b(?:firma(?:\s+(?:del\s+)?dipendente)?|timbro)\b/i.test(text) ? "signature_label" :
        /matricola/i.test(text) ? "employee_id_label" :
        /(?:residenza|indirizzo|domicilio|via|viale|piazza|\bcap\b)/i.test(text) ? "address_or_residence_label" :
        /(?:telefono|cellulare)/i.test(text) ? "phone_label" :
        /(?:email|e-mail)/i.test(text) ? "email_label" :
        /iban/i.test(text) ? "iban_label" :
        /(?:partita\s+iva|p\.?\s?iva)/i.test(text) ? "tax_identifier_label" :
        /(?:\bc\/c\b|conto\s+corrente|numero\s+conto|coordinate\s+bancarie)/i.test(text) ? "bank_account_label" :
        /(?:cod(?:ice)?\s*fiscale|cod\.\s*fisc|\bcf\b)/i.test(text) ? "fiscal_code_label" :
        "identity_label";
      candidates.push({ category, bbox: valid ? { ...box } : null, geometryAvailable: !!valid });
    }
  }

  // OCR and PDF text layers may split an identifier across adjacent words.
  // Join only short same-baseline runs; the resulting box is a review candidate,
  // never an automatically applied redaction.
  const positioned = spans.filter(item => String(item?.text || "").trim() && validBox(item?.bbox))
    .slice().sort((a,b) => {
      const ay=(a.bbox.y0+a.bbox.y1)/2, by=(b.bbox.y0+b.bbox.y1)/2;
      return ay-by || a.bbox.x0-b.bbox.x0;
    });
  for (let i=0;i<positioned.length;i++) {
    const run=[positioned[i]];
    for (let j=i+1;j<positioned.length && run.length<6;j++) {
      const previous=run[run.length-1], next=positioned[j];
      const height=Math.max(previous.bbox.y1-previous.bbox.y0,next.bbox.y1-next.bbox.y0);
      const sameLine=Math.abs((next.bbox.y0+next.bbox.y1-previous.bbox.y0-previous.bbox.y1)/2)<=Math.max(3,height*0.55);
      const gap=next.bbox.x0-previous.bbox.x1;
      if(!sameLine || gap<0 || gap>Math.max(24,height*1.8))break;
      run.push(next);
      if(run.length<2)continue;
      const text=run.map(item=>String(item.text).trim()).join(" ");
      const compact=text.replace(/\s+/g,"");
      const matched=patterns.some(([category,pattern])=>{
        pattern.lastIndex=0;
        return pattern.test(text) || (category==="fiscal_code" && pattern.test(compact));
      });
      if(!matched)continue;
      const box={
        x0:Math.min(...run.map(item=>item.bbox.x0)),
        y0:Math.min(...run.map(item=>item.bbox.y0)),
        x1:Math.max(...run.map(item=>item.bbox.x1)),
        y1:Math.max(...run.map(item=>item.bbox.y1))
      };
      addMatches(text,box,true);
    }
  }
  const unique=new Map();
  for(const item of candidates){
    const box=item.bbox;
    const key=[item.category,box?.x0,box?.y0,box?.x1,box?.y1].join(":");
    if(!unique.has(key))unique.set(key,item);
  }
  return {
    pageNumber,
    candidates:[...unique.values()],
    reviewRequired:true,
    safeToShare:false,
    unsupportedCategories:["full_name","signature","qr_code","barcode","document_metadata","unlabelled_address"]
  };
}
