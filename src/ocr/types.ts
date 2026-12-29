/** Formato mínimo do resultado do OCR (compatível com o que `recognizeText` devolve). */
export interface OcrFrame {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
export interface OcrLine {
  text: string;
  frame: OcrFrame;
}
export interface OcrBlock {
  lines: OcrLine[];
}
export interface OcrResult {
  blocks: OcrBlock[];
}

export interface ParsedItem {
  name: string;
  /** Pode ser fracionada (0,378 kg). */
  quantity: number;
  unitCents: number | null;
  /** Valor total da linha, em centavos. */
  totalCents: number;
  /**
   * "high": quantidade × unitário confere com o total (ou a nota só traz o total).
   * "low": a conta não confere ou o nome/valor foram juntados com incerteza. Vale destacar na revisão.
   */
  confidence: "high" | "low";
}

export interface ParsedReceipt {
  restaurant: string | null;
  /** AAAA-MM-DD */
  date: string | null;
  items: ParsedItem[];
  subtotalCents: number | null;
  /** Taxa de serviço (também chamada de acréscimo, gorjeta...). */
  feeCents: number | null;
  discountCents: number | null;
  totalCents: number | null;
  /** Avisos em português, para mostrar na tela de revisão. */
  warnings: string[];
}
