import type { OcrResult } from "./types";

/**
 * Junta as linhas do OCR que estão na mesma altura (ex.: o nome à esquerda e o preço à direita)
 * em uma só linha de texto, de cima para baixo. Linhas que o OCR separou mas ficam na mesma
 * altura viram uma só. Se a foto estiver muito inclinada, elas continuam separadas, e o
 * interpretador as casa depois pela ordem.
 */
export function rowsFromOcr(ocr: OcrResult): string[] {
  const lines = ocr.blocks
    .flatMap((block) => block.lines)
    .filter((line) => line.text.trim().length > 0)
    .map((line) => ({ ...line.frame, text: line.text.trim() }))
    .sort((a, b) => a.top - b.top || a.left - b.left);

  type Row = {
    top: number;
    bottom: number;
    parts: { left: number; text: string }[];
  };
  const rows: Row[] = [];

  for (const line of lines) {
    const last = rows[rows.length - 1];
    if (last) {
      const overlap =
        Math.min(last.bottom, line.bottom) - Math.max(last.top, line.top);
      const smaller = Math.min(last.bottom - last.top, line.bottom - line.top);
      if (smaller > 0 && overlap >= smaller * 0.5) {
        last.parts.push({ left: line.left, text: line.text });
        last.top = Math.min(last.top, line.top);
        last.bottom = Math.max(last.bottom, line.bottom);
        continue;
      }
    }
    rows.push({
      top: line.top,
      bottom: line.bottom,
      parts: [{ left: line.left, text: line.text }],
    });
  }

  return rows.map((row) =>
    row.parts
      .sort((a, b) => a.left - b.left)
      .map((part) => part.text)
      .join(" "),
  );
}
