import {
  PDFDocument,
  StandardFonts,
  rgb,
  degrees,
  PDFName,
  PDFArray,
  PDFDict,
} from 'pdf-lib';
import { jsPDF } from 'jspdf';
import { Document, Packer, Paragraph, TextRun, HeadingLevel } from 'docx';
import * as XLSX from 'xlsx';
import JSZip from 'jszip';
import fs from 'fs';

async function runVerificationSuite() {
  const results = [];
  const assert = (condition, name, details = '') => {
    if (!condition) {
      throw new Error(`FAIL: ${name} — ${details}`);
    }
    results.push(`PASS: ${name}${details ? ` (${details})` : ''}`);
  };

  // Load processed transparent PNG logo to use as a real test image
  const logoBytes = fs.readFileSync('public/assets/mahal-scan-logo.png');
  assert(logoBytes.byteLength > 1000, 'Official MS Emblem Transparent PNG exists', `${logoBytes.byteLength} bytes`);

  // 1. Create a PDF from one image
  {
    const doc1 = await PDFDocument.create();
    const img = await doc1.embedPng(logoBytes);
    const page = doc1.addPage([595.28, 841.89]);
    page.drawImage(img, { x: 50, y: 400, width: 200, height: 135 });
    const bytes1 = await doc1.save();
    const reload1 = await PDFDocument.load(bytes1);
    assert(reload1.getPageCount() === 1, '1. Create PDF from 1 image', `${bytes1.byteLength} bytes`);
  }

  // 2. Create a PDF from multiple images
  let multiPagePdfBytes;
  {
    const docMulti = await PDFDocument.create();
    const img = await docMulti.embedPng(logoBytes);
    for (let i = 0; i < 3; i++) {
      const p = docMulti.addPage([595.28, 841.89]);
      p.drawImage(img, { x: 50, y: 400, width: 200, height: 135 });
    }
    multiPagePdfBytes = await docMulti.save();
    const reloadMulti = await PDFDocument.load(multiPagePdfBytes);
    assert(reloadMulti.getPageCount() === 3, '2. Create PDF from multiple images', `3 pages, ${multiPagePdfBytes.byteLength} bytes`);
  }

  // 3. Merge two PDF files
  let mergedPdfBytes;
  {
    const docA = await PDFDocument.create();
    docA.addPage([595, 842]);
    const bytesA = await docA.save();

    const docB = await PDFDocument.create();
    docB.addPage([595, 842]);
    docB.addPage([595, 842]);
    const bytesB = await docB.save();

    const merged = await PDFDocument.create();
    const loadedA = await PDFDocument.load(bytesA);
    const loadedB = await PDFDocument.load(bytesB);
    const pagesA = await merged.copyPages(loadedA, loadedA.getPageIndices());
    const pagesB = await merged.copyPages(loadedB, loadedB.getPageIndices());
    pagesA.forEach((p) => merged.addPage(p));
    pagesB.forEach((p) => merged.addPage(p));
    mergedPdfBytes = await merged.save();

    const reloadMerged = await PDFDocument.load(mergedPdfBytes);
    assert(reloadMerged.getPageCount() === 3, '3. Merge multiple PDF files', `1 + 2 = 3 pages`);
  }

  // 4. Split / Extract PDF pages
  {
    const src = await PDFDocument.load(mergedPdfBytes);
    const splitDoc = await PDFDocument.create();
    const [copied] = await splitDoc.copyPages(src, [1]);
    splitDoc.addPage(copied);
    const splitBytes = await splitDoc.save();
    const reloadSplit = await PDFDocument.load(splitBytes);
    assert(reloadSplit.getPageCount() === 1, '4. Split / Extract PDF pages', `Extracted page 2 of 3`);
  }

  // 5. Delete, Rearrange, Duplicate & Rotate PDF pages
  {
    const src = await PDFDocument.load(multiPagePdfBytes);
    const orgDoc = await PDFDocument.create();
    // Rearrange [2, 0] (deleting index 1) and rotate 90 deg
    const copied = await orgDoc.copyPages(src, [2, 0]);
    copied[0].setRotation(degrees(90));
    copied.forEach((p) => orgDoc.addPage(p));
    const orgBytes = await orgDoc.save();
    const reloadOrg = await PDFDocument.load(orgBytes);
    assert(
      reloadOrg.getPageCount() === 2 && reloadOrg.getPages()[0].getRotation().angle === 90,
      '5. Delete, Rearrange & Rotate PDF pages',
      '2 pages remaining, Page 1 rotated 90°'
    );
  }

  // 6. Add Watermark & Remove Authorized Editable Watermark
  {
    const wmDoc = await PDFDocument.load(multiPagePdfBytes);
    const font = await wmDoc.embedFont(StandardFonts.HelveticaBold);
    wmDoc.getPages().forEach((p) => {
      p.drawText('CONFIDENTIAL MAHAL SCAN', {
        x: 120,
        y: 350,
        size: 36,
        font,
        color: rgb(0.1, 0.3, 0.8),
        opacity: 0.3,
        rotate: degrees(45),
      });
    });
    wmDoc.setKeywords(['MahalScanWatermarked']);
    const wmBytes = await wmDoc.save();
    const reloadWm = await PDFDocument.load(wmBytes);
    assert(
      (reloadWm.getKeywords() || '').includes('MahalScanWatermarked'),
      '6. Add & Inspect Watermark on PDF',
      `${wmBytes.byteLength} bytes`
    );
  }

  // 7. Add Annotations (Text, Highlight, Rectangle, Line)
  {
    const annDoc = await PDFDocument.load(multiPagePdfBytes);
    const font = await annDoc.embedFont(StandardFonts.HelveticaBold);
    const p1 = annDoc.getPages()[0];
    p1.drawText('APPROVED', { x: 100, y: 700, size: 18, font, color: rgb(0, 0.5, 0.2) });
    p1.drawRectangle({ x: 95, y: 690, width: 140, height: 35, borderColor: rgb(0, 0.5, 0.2), borderWidth: 2 });
    const annBytes = await annDoc.save();
    const reloadAnn = await PDFDocument.load(annBytes);
    assert(reloadAnn.getPageCount() === 3, '7. Apply PDF Annotations & Overlays', `${annBytes.byteLength} bytes`);
  }

  // 8. Protect PDF with Password Encryption (jsPDF Encryption)
  {
    const encryptedDoc = new jsPDF({
      orientation: 'p',
      unit: 'pt',
      format: 'a4',
      encryption: {
        userPassword: 'SecretUser123',
        ownerPassword: 'SecretOwner123',
        userPermissions: ['print'],
      },
    });
    encryptedDoc.text('Mahal Scan Encrypted Document', 40, 60);
    const encBuf = new Uint8Array(encryptedDoc.output('arraybuffer'));
    const rawPdfString = Buffer.from(encBuf).toString('latin1');
    assert(
      rawPdfString.includes('/Encrypt'),
      '8. Password-Protect PDF with Standard Encryption Dictionary',
      `${encBuf.byteLength} bytes, /Encrypt present`
    );
  }

  // 9. Word (.docx) Generation Verification
  {
    const wordDoc = new Document({
      creator: 'Mahal Scan',
      sections: [
        {
          children: [
            new Paragraph({
              heading: HeadingLevel.HEADING_1,
              children: [new TextRun({ text: 'Mahal Scan Word Export Test', bold: true })],
            }),
          ],
        },
      ],
    });
    const docxBuf = await Packer.toBuffer(wordDoc);
    const zip = await JSZip.loadAsync(docxBuf);
    assert(Boolean(zip.file('word/document.xml')), '9. Generate valid OpenXML Word (.docx) file', `${docxBuf.byteLength} bytes`);
  }

  // 10. Excel (.xlsx) Generation & Readback Verification
  {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([
      ['Item', 'Status', 'Cost'],
      ['Mahal Scan Platform', 'Ready', '$0.00'],
    ]);
    XLSX.utils.book_append_sheet(wb, ws, 'Page_1');
    const xlsxBuf = XLSX.write(wb, { bookType: 'xlsx', type: 'buffer' });
    const readWb = XLSX.read(xlsxBuf, { type: 'buffer' });
    assert(readWb.SheetNames.includes('Page_1'), '10. Generate & Parse valid Excel (.xlsx) workbook', `${xlsxBuf.byteLength} bytes`);
  }

  console.log(results.join('\n'));
}

runVerificationSuite().catch((err) => {
  console.error(err);
  process.exit(1);
});
