import { rowsFromOcr } from "../rows";
import { parseReceiptFromOcr } from "../parseReceipt";
import type { OcrResult } from "../types";

const line = (
  text: string,
  left: number,
  top: number,
  right: number,
  bottom: number,
) => ({
  text,
  frame: { left, top, right, bottom },
});

describe("rowsFromOcr", () => {
  it("junta nome (esquerda) e valor (direita) que estão na mesma altura, mesmo em blocos diferentes", () => {
    const ocr: OcrResult = {
      blocks: [
        {
          lines: [
            line("BILLY", 10, 100, 80, 120),
            line("MESTRE CHURRASQUEIRO", 10, 130, 200, 150),
          ],
        },
        {
          lines: [
            line("32,00", 300, 101, 350, 121),
            line("34,00", 300, 131, 350, 151),
          ],
        },
      ],
    };
    expect(rowsFromOcr(ocr)).toEqual([
      "BILLY 32,00",
      "MESTRE CHURRASQUEIRO 34,00",
    ]);
  });

  it("não junta linhas de alturas diferentes e ignora texto vazio", () => {
    const ocr: OcrResult = {
      blocks: [
        {
          lines: [
            line("A", 0, 0, 20, 20),
            line("  ", 0, 25, 20, 45),
            line("B", 0, 50, 20, 70),
          ],
        },
      ],
    };
    expect(rowsFromOcr(ocr)).toEqual(["A", "B"]);
  });

  it("ordena de cima para baixo e da esquerda para a direita", () => {
    const ocr: OcrResult = {
      blocks: [
        {
          lines: [
            line("7,00", 300, 60, 350, 80),
            line("COCA", 10, 60, 90, 80),
            line("TOTAL", 10, 0, 90, 20),
          ],
        },
      ],
    };
    expect(rowsFromOcr(ocr)).toEqual(["TOTAL", "COCA 7,00"]);
  });

  it("de ponta a ponta: do OCR com posições ao recibo interpretado", () => {
    const rows: [string, string][] = [
      ["PRODUTO QTD X V.UNT TOTAL", ""],
      ["BILLY", "32,00"],
      ["REFRIGERANTE LATA 2UN X 7,00", "14,00"],
      ["SUB-TOTAL:", "46,00"],
      ["TAXA SERVICO:", "4,60"],
      ["TOTAL GERAL:", "50,60"],
    ];
    const ocr: OcrResult = {
      blocks: rows.map(([left, right], i) => ({
        lines: [
          line(left, 10, 100 + i * 30, 250, 120 + i * 30),
          ...(right ? [line(right, 300, 101 + i * 30, 350, 121 + i * 30)] : []),
        ],
      })),
    };
    const r = parseReceiptFromOcr(ocr);
    expect(r.items.map((i) => [i.name, i.quantity, i.totalCents])).toEqual([
      ["BILLY", 1, 3200],
      ["REFRIGERANTE LATA", 2, 1400],
    ]);
    expect(r).toMatchObject({
      subtotalCents: 4600,
      feeCents: 460,
      totalCents: 5060,
      warnings: [],
    });
  });
});
