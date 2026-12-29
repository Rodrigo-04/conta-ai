export type DecimalMode = "comma" | "dot";

const COMMA_MONEY = /^\d{1,3}(?:\.\d{3})+,\d{2}$|^\d+,\d{2}$/;
const DOT_MONEY = /^\d{1,3}(?:,\d{3})+\.\d{2}$|^\d+\.\d{2}$/;

/** Troca letras que o OCR confunde com dígitos (O→0, I/l→1) em textos que parecem número. */
function fixDigits(token: string): string {
  if (!/\d/.test(token)) return token;
  if (!/^[\dOoIl.,]+$/.test(token)) return token;
  return token.replace(/[Oo]/g, "0").replace(/[Il]/g, "1");
}

/** Tira "R$" e os símbolos em volta ("+", "=", parênteses, dois-pontos). */
export function cleanToken(raw: string): string {
  return raw.replace(/R\$/gi, "").replace(/^[^\dA-Za-z#]+|[^\dA-Za-z#]+$/g, "");
}

/** "1.234,56" (ou "1,234.56" no modo ponto) → centavos. Devolve null se não for dinheiro. */
export function parseMoney(raw: string, mode: DecimalMode): number | null {
  const token = fixDigits(cleanToken(raw));
  if (mode === "comma") {
    if (!COMMA_MONEY.test(token)) return null;
    const [whole, cents] = token.replace(/\./g, "").split(",");
    return Number(whole) * 100 + Number(cents);
  }
  if (!DOT_MONEY.test(token)) return null;
  const [whole, cents] = token.replace(/,/g, "").split(".");
  return Number(whole) * 100 + Number(cents);
}

/** Decide se a nota usa vírgula (Brasil) ou ponto (estrangeira) nos centavos. */
export function detectMode(lines: readonly string[]): DecimalMode {
  let comma = 0;
  let dot = 0;
  for (const line of lines) {
    for (const token of line.split(/\s+/)) {
      if (parseMoney(token, "comma") !== null) comma += 1;
      else if (parseMoney(token, "dot") !== null) dot += 1;
    }
  }
  return dot > comma ? "dot" : "comma";
}
