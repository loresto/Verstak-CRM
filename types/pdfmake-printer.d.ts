declare module "pdfmake/src/printer" {
  import type { Readable } from "node:stream";

  export default class PdfPrinter {
    constructor(fonts: Record<string, { normal: string; bold: string; italics: string; bolditalics: string }>);
    createPdfKitDocument(definition: unknown, options?: Record<string, unknown>): Readable & { end: () => void };
  }
}
