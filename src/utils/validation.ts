import fs from 'node:fs/promises';
import JSZip from 'jszip';
import { PDFDocument } from 'pdf-lib';
export async function validatePptx(file: string, expected: number): Promise<void> {
  const zip = await JSZip.loadAsync(await fs.readFile(file));
  const slideFiles = Object.keys(zip.files).filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f));
  if (
    slideFiles.length !== expected ||
    !zip.file('[Content_Types].xml') ||
    !zip.file('ppt/presentation.xml')
  )
    throw new Error('PPTX validation failed: package structure or slide count mismatch.');
  for (const file of slideFiles) {
    const xml = await zip.file(file)!.async('string');
    if (!xml.includes('<a:t>')) throw new Error('PPTX slide has no editable text.');
  }
}
export async function validatePdf(file: string, expected: number): Promise<void> {
  const buffer = await fs.readFile(file);
  if (!buffer.subarray(0, 5).equals(Buffer.from('%PDF-')))
    throw new Error('PDF header is invalid.');
  const pdf = await PDFDocument.load(buffer);
  if (pdf.getPageCount() !== expected) throw new Error('PDF and PPTX slide counts do not match.');
}
