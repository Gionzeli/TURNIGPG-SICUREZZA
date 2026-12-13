import test from "node:test";
import assert from "node:assert/strict";
import { groupOcrWordsIntoLines, findSensitiveRedactionRects } from "../gemini-document-input.js";

const word=(text,x0,y0,x1,y1)=>({text,bbox:{x0,y0,x1,y1},confidence:95});

test("raggruppa le parole OCR per riga rispettando l'ordine orizzontale",()=>{
 const lines=groupOcrWordsIntoLines([word("Mario",80,10,110,24),word("NOME:",10,10,65,24),word("Rossi",115,10,145,24),word("PAGA",10,40,45,54)]);
 assert.equal(lines.length,2);
 assert.equal(lines[0].text,"NOME: Mario Rossi");
});

test("oscura le righe con etichette personali e il valore nella riga successiva",()=>{
 const rects=findSensitiveRedactionRects([
  word("MATRICOLA:",10,10,80,24),word("123456",90,10,145,24),
  word("CODICE",10,40,55,54),word("FISCALE",58,40,100,54),
  word("RSSMRA80A01H501U",105,40,260,54)
 ],400,300);
 assert.ok(rects.length>=2);
 assert.ok(rects.some(r=>r.reason==="sensitive-label-and-value"));
});

test("oscura IBAN, email e telefono anche senza etichetta",()=>{
 const rects=findSensitiveRedactionRects([
  word("IT60X0542811101000000123456",10,10,240,24),
  word("utente@example.it",10,40,160,54),
  word("+39",10,70,35,84),word("3331234567",40,70,130,84)
 ],400,300);
 assert.equal(rects.length,3);
});

test("firma oscura l'area firma, non soltanto la parola",()=>{
 const rects=findSensitiveRedactionRects([word("Firma",10,20,45,34)],300,200);
 assert.equal(rects.length,1);
 assert.equal(rects[0].reason,"signature-area");
 assert.equal(rects[0].width,300);
 assert.ok(rects[0].height>34);
});

test("non oscura normali righe di competenze o turni",()=>{
 const rects=findSensitiveRedactionRects([
  word("PAGA",10,10,45,24),word("BASE",50,10,80,24),word("1.528,88",90,10,145,24),
  word("27/12/2026",10,40,90,54),word("06:00-14:00",100,40,170,54),word("VARCO",180,40,220,54)
 ],400,300);
 assert.equal(rects.length,0);
});
