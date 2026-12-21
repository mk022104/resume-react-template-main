const mammoth = require('mammoth');
const { Document, Packer, Paragraph, TextRun } = require('docx');
const pdfParse = require('pdf-parse');

const MAX_FILE_BYTES = 3 * 1024 * 1024;
const PDF_COMPRESS_MAX_BYTES = 1000 * 1024;

const jsonError = (status, error) => ({ status, body: { error } });

const createPdf = async (text) => {
  const { default: PDFDocument } = await import('pdfkit');
  return new Promise((resolve, reject) => {
  const document = new PDFDocument({ size: 'LETTER', margin: 54 });
  const chunks = [];
  document.on('data', (chunk) => chunks.push(chunk));
  document.on('end', () => resolve(Buffer.concat(chunks)));
  document.on('error', reject);
  document.font('Helvetica').fontSize(11).lineGap(4).text(text || 'No readable text was found in this document.');
  document.end();
  });
};

const createDocx = async (text) => {
  const paragraphs = String(text || 'No readable text was found in this PDF.')
    .split(/\r?\n/)
    .map((line) => new Paragraph({ children: [new TextRun(line)] }));
  return Packer.toBuffer(new Document({ sections: [{ children: paragraphs }] }));
};

const parsePdfText = async (fileBuffer) => {
  const result = await pdfParse(fileBuffer);
  return result.text;
};

const createCompressedPdf = async (fileBuffer) => {
  const extracted = await parsePdfText(fileBuffer);
  const output = await createPdf(extracted);
  if (output.length > PDF_COMPRESS_MAX_BYTES) {
    throw new Error('The compressed PDF is still larger than 1000 KB.');
  }
  return output;
};

const convertFile = async ({ method, body }) => {
  if (method !== 'POST') return jsonError(405, 'Method not allowed.');

  const source = body?.source === 'docx'
    ? 'docx'
    : body?.source === 'pdf'
      ? 'pdf'
      : body?.source === 'pdf-compress'
        ? 'pdf-compress'
        : '';
  const target = source === 'docx' ? 'pdf' : source === 'pdf' ? 'docx' : source === 'pdf-compress' ? 'pdf' : '';
  if (!source || typeof body?.fileData !== 'string' || !body.fileData) {
    return jsonError(400, 'Provide a DOCX or PDF file for conversion.');
  }

  const encoded = body.fileData.replace(/^data:[^;]+;base64,/, '');
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(encoded)) return jsonError(400, 'The uploaded file data is invalid.');
  const fileBuffer = Buffer.from(encoded, 'base64');
  if (!fileBuffer.length || fileBuffer.length > MAX_FILE_BYTES) {
    return jsonError(413, 'Files must be between 1 byte and 3 MB.');
  }

  try {
    let output;
    if (source === 'docx') {
      const extracted = await mammoth.extractRawText({ buffer: fileBuffer });
      output = await createPdf(extracted.value);
    } else if (source === 'pdf') {
      output = await createDocx(await parsePdfText(fileBuffer));
    } else {
      output = await createCompressedPdf(fileBuffer);
    }

    return {
      status: 200,
      body: {
        fileName: `${String(body.fileName || 'document').replace(/\.[^.]+$/, '')}.${target}`,
        fileData: output.toString('base64'),
        fileSize: output.length,
        mimeType: target === 'pdf'
          ? 'application/pdf'
          : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      },
    };
  } catch (error) {
    return jsonError(422, error.message || 'This file could not be converted. Make sure it is a valid, text-based document.');
  }
};

module.exports = convertFile;
