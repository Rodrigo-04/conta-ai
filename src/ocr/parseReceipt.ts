import { detectMode, parseMoney, type DecimalMode } from "./money";
import { rowsFromOcr } from "./rows";
import type { OcrResult, ParsedItem, ParsedReceipt } from "./types";

/* ---------- utilidades de texto ---------- */

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase();

const lettersIn = (s: string) => (s.match(/[A-Za-z]/g) ?? []).length;

const QTY_RE = /^\d+(?:[.,]\d{1,3})?$/;
const GLUED_RE = /^(\d+(?:[.,]\d+)?)(UN|UND|UNID|UNI|KG|LT|CX|PC|PCT)$/i;
const UNIT_WORD_RE = /^(UN|UND|UNID|UNI|KG|LT|CX|PC|PCT)$/i;
const TAX_CODE_RE = /^(?:[FTIN]\d|T[CE])$/i; // F1, T1, I1, N1, Tc, Te (código de tributação)
const X_RE = /^[xX×]$/;
const GLUED_UNIT_SUFFIX_RE = /^(.*\d(?:ML|L|G|KG)?)(UNID|UND|UNI|UN)$/i; // "350MLUNID" → "350ML"

const HEADER_RE =
  /DESCRI|PRODUTO|\bQTD?E?\b.*\b(UN|VL|PRECO|PRE\s?O)\b|ITEM.*COD/;
const SUMMARY_RE =
  /SUB[\s-]?TOTAL|VALOR\s+TOTAL|^\s*TOTAL\b|QTD\.?\s+TOTAL|TOTAL\s+GERAL|AMOUNT\s+DUE/;
const ZONE_NOISE_RE =
  /DOCUMENTO\s+FISCAL|CUPOM|CONSUMIDOR|OBRIGAD|VOLTE|\bMESA\b|CNPJ|\bCPF\b|\bIE\b|EMISSAO|AGUARDE|SOLICITANTE|GERENCIAL|OPERADOR|UNIDADE/;
const TITLE_RE =
  /CNPJ|CPF|\bIE\b|CUPOM|NFC|DANFE|DOCUMENTO|CONFERENCIA|RELATORIO|AGUARDE|NOTA\s+FISCAL|INVOICE|^\d/;
const FEE_RE = /TAXA|SERV|ACRESC|GORJETA/;
const DISCOUNT_RE = /DESCONTO|\bDESC\b/;

const toNumber = (text: string) => Number(text.replace(",", "."));

/* ---------- análise de uma linha ---------- */

interface LineInfo {
  /** complete: nome + valores · numbers: só valores · name: só nome · other: nada útil */
  kind: "complete" | "numbers" | "name" | "other";
  name: string;
  quantity: number | null;
  unitCents: number | null;
  totalCents: number | null;
  startsWithNumber: boolean;
}

function cleanName(tokens: string[]): string {
  let parts = tokens
    .map((t) => t.replace(/#\d+#[\d.,]+#/g, "").replace(/#/g, ""))
    .filter((t) => t.length > 0);
  while (parts.length > 0 && /^\d+$/.test(parts[0])) parts.shift(); // nº do item e código
  while (
    parts.length > 0 &&
    (UNIT_WORD_RE.test(parts[parts.length - 1]) ||
      TAX_CODE_RE.test(parts[parts.length - 1]))
  ) {
    parts.pop();
  }
  if (parts.length > 0) {
    const last = parts[parts.length - 1];
    const glued = GLUED_UNIT_SUFFIX_RE.exec(last);
    if (glued) parts = [...parts.slice(0, -1), glued[1]];
  }
  return parts
    .join(" ")
    .replace(/^[^\dA-Za-z]+|[^\dA-Za-z)]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function analyze(line: string, mode: DecimalMode): LineInfo {
  const tokens = line.replace(/\|/g, " ").split(/\s+/).filter(Boolean);
  const money = tokens.map((t) => parseMoney(t, mode));
  const moneyIdx = money.flatMap((m, i) => (m === null ? [] : [i]));
  const startsWithNumber = tokens.length > 0 && /^\d+$/.test(tokens[0]);

  if (moneyIdx.length === 0) {
    const name = cleanName(tokens);
    return {
      kind: lettersIn(name) >= 3 ? "name" : "other",
      name,
      quantity: null,
      unitCents: null,
      totalCents: null,
      startsWithNumber,
    };
  }

  const totalIdx = moneyIdx[moneyIdx.length - 1];
  const unitIdx = moneyIdx.length >= 2 ? moneyIdx[moneyIdx.length - 2] : -1;
  const totalCents = money[totalIdx] as number;
  const unitCents = unitIdx >= 0 ? (money[unitIdx] as number) : null;

  // --- quantidade ---
  let qtyIdx = -1;
  let quantity: number | null = null;
  const take = (idx: number): boolean => {
    const glued = GLUED_RE.exec(tokens[idx] ?? "");
    if (glued) {
      qtyIdx = idx;
      quantity = toNumber(glued[1]);
      return true;
    }
    if (QTY_RE.test(tokens[idx] ?? "")) {
      qtyIdx = idx;
      quantity = toNumber(tokens[idx]);
      return true;
    }
    return false;
  };

  // 1) "2UN X 7,00", "1 UN X 16,00", "3 X 5,00"
  for (let i = 0; i < totalIdx && qtyIdx < 0; i++) {
    const next = tokens[i + 1];
    const afterUnit = UNIT_WORD_RE.test(next ?? "") ? tokens[i + 2] : undefined;
    if (X_RE.test(next ?? "") || X_RE.test(afterUnit ?? "")) take(i);
  }
  // 2) o número logo antes do valor unitário ("... 5 5,90 29,50", "... 0,378 86,00 32,50")
  if (qtyIdx < 0 && unitIdx > 0) {
    let j = unitIdx - 1;
    if (UNIT_WORD_RE.test(tokens[j] ?? "") || TAX_CODE_RE.test(tokens[j] ?? ""))
      j -= 1;
    if (j >= 0) take(j);
  }
  // 3) "1UN F1 4,00" (só o total na linha)
  if (qtyIdx < 0) {
    for (let i = 0; i < totalIdx && qtyIdx < 0; i++) {
      if (GLUED_RE.test(tokens[i])) take(i);
      else if (QTY_RE.test(tokens[i]) && UNIT_WORD_RE.test(tokens[i + 1] ?? ""))
        take(i);
    }
  }
  // 4) notas estrangeiras (ponto decimal): a quantidade vem antes do nome
  let nameStart = 0;
  if (
    qtyIdx < 0 &&
    mode === "dot" &&
    /^\d{1,3}$/.test(tokens[0]) &&
    tokens.length > 2
  ) {
    qtyIdx = 0;
    quantity = toNumber(tokens[0]);
    nameStart = 1;
  }

  const xIdx = tokens.findIndex((t, i) => i < totalIdx && X_RE.test(t));
  const cutCandidates = [
    totalIdx,
    unitIdx >= 0 ? unitIdx : Infinity,
    xIdx >= 0 ? xIdx : Infinity,
  ];
  if (qtyIdx > 0) cutCandidates.push(qtyIdx);
  const cut = Math.min(...cutCandidates);
  const name = cleanName(tokens.slice(nameStart, cut));

  return {
    kind: lettersIn(name) >= 2 ? "complete" : "numbers",
    name,
    quantity,
    unitCents,
    totalCents,
    startsWithNumber,
  };
}

function toItem(name: string, info: LineInfo, forceLow = false): ParsedItem {
  const quantity = info.quantity ?? 1;
  const total = info.totalCents as number;
  const unit = info.unitCents;
  const conferes =
    unit === null ||
    Math.abs(quantity * unit - total) <= Math.max(2, total * 0.005);
  return {
    name: name || "Item sem nome (confira)",
    quantity,
    unitCents: unit,
    totalCents: total,
    confidence: conferes && !forceLow && name ? "high" : "low",
  };
}

/* ---------- cabeçalho: restaurante e data ---------- */

function titleCase(text: string): string {
  return text
    .toLowerCase()
    .split(/\s+/)
    .map((w) => (w.length > 2 ? w[0].toUpperCase() + w.slice(1) : w))
    .join(" ");
}

function findRestaurant(lines: string[], limit: number): string | null {
  for (const line of lines.slice(0, Math.min(6, limit))) {
    const f = fold(line).trim();
    if (lettersIn(f) < 5 || TITLE_RE.test(f)) continue;
    const cleaned = line
      .replace(/\b(LTDA|ME|EPP|EIRELI|S\/A|SA)\b\.?/gi, "")
      .replace(/\s+/g, " ")
      .trim();
    if (lettersIn(cleaned) >= 4) return titleCase(cleaned);
  }
  return null;
}

function findDate(lines: string[]): string | null {
  for (const line of lines) {
    const m = /\b(\d{2})\/(\d{2})\/(\d{4})\b/.exec(line);
    if (!m) continue;
    const [day, month, year] = [Number(m[1]), Number(m[2]), Number(m[3])];
    if (
      month >= 1 &&
      month <= 12 &&
      day >= 1 &&
      day <= 31 &&
      year >= 2000 &&
      year <= 2100
    ) {
      return `${m[3]}-${m[2]}-${m[1]}`;
    }
  }
  return null;
}

/* ---------- interpretador ---------- */

interface Entry {
  pos: number;
  info: LineInfo;
}

export function parseReceiptRows(rawLines: readonly string[]): ParsedReceipt {
  const lines = rawLines.map((l) => l.replace(/\u00A0/g, " ").trim());
  const folded = lines.map(fold);
  const mode = detectMode(lines);
  const warnings: string[] = [];

  // Onde começam e terminam os itens: depois do cabeçalho de colunas, antes do subtotal/total.
  let summaryIdx = folded.findIndex((l) => SUMMARY_RE.test(l));
  if (summaryIdx < 0) summaryIdx = lines.length;
  let start = -1;
  const firstHeader = folded.findIndex(
    (l, i) => i < summaryIdx && HEADER_RE.test(l),
  );
  if (firstHeader >= 0) {
    start = firstHeader + 1;
    while (start < summaryIdx && HEADER_RE.test(folded[start])) start += 1;
  } else {
    start = lines.findIndex(
      (l, i) => i < summaryIdx && analyze(l, mode).kind === "complete",
    );
    if (start < 0) start = 0;
  }

  const complete: Entry[] = [];
  const names: Entry[] = [];
  const numbers: Entry[] = [];
  let previous: { kind: "name"; entry: Entry } | null = null;

  for (let i = start; i < summaryIdx; i++) {
    if (!lines[i] || ZONE_NOISE_RE.test(folded[i])) {
      continue;
    }
    const info = analyze(lines[i], mode);
    const hasText = info.totalCents === null && info.name.length > 0;

    // Continuação de nome que quebrou de linha ("... PREMI" / "UM")
    if (
      hasText &&
      !info.startsWithNumber &&
      previous &&
      previous.entry.info.startsWithNumber &&
      previous.entry.pos === i - 1
    ) {
      previous.entry.info.name = `${previous.entry.info.name} ${info.name}`;
      previous.entry.pos = i;
      continue;
    }

    const entry: Entry = { pos: i, info };
    if (info.kind === "complete") complete.push(entry);
    else if (info.kind === "numbers") numbers.push(entry);
    else if (info.kind === "name") names.push(entry);
    previous = info.kind === "name" ? { kind: "name", entry } : null;
  }

  // Casa nomes soltos com linhas só de valores (nota inclinada ou item em duas linhas).
  const drafts: { pos: number; item: ParsedItem }[] = complete.map((e) => ({
    pos: e.pos,
    item: toItem(e.info.name, e.info),
  }));
  const usedNames = new Set<number>();
  const usedNumbers = new Set<number>();
  const sameCount = names.length === numbers.length;

  if (sameCount) {
    names.forEach((n, k) => {
      usedNames.add(k);
      usedNumbers.add(k);
      drafts.push({
        pos: n.pos,
        item: toItem(n.info.name, { ...numbers[k].info }),
      });
    });
  } else {
    numbers.forEach((num, k) => {
      let best = -1;
      let bestDist = 3;
      names.forEach((n, idx) => {
        const dist = Math.abs(n.pos - num.pos);
        if (!usedNames.has(idx) && dist < bestDist) {
          bestDist = dist;
          best = idx;
        }
      });
      if (best >= 0) {
        usedNames.add(best);
        usedNumbers.add(k);
        drafts.push({
          pos: names[best].pos,
          item: toItem(names[best].info.name, num.info, true),
        });
      }
    });
  }
  names.forEach((n, idx) => {
    if (!usedNames.has(idx))
      warnings.push(`Linha sem valor ignorada: ${n.info.name}`);
  });
  numbers.forEach((n, idx) => {
    if (usedNumbers.has(idx)) return;
    drafts.push({ pos: n.pos, item: toItem("", n.info, true) });
    warnings.push("Há um valor sem nome na nota. Confira os itens.");
  });

  const items = drafts.sort((a, b) => a.pos - b.pos).map((d) => d.item);

  // Subtotal, taxa, desconto e total.
  let subtotal: number | null = null;
  let fee: number | null = null;
  let discount: number | null = null;
  let total: number | null = null;
  for (let i = summaryIdx; i < lines.length; i++) {
    const tokens = lines[i].split(/\s+/);
    const amounts = tokens
      .map((t) => parseMoney(t, mode))
      .filter((m): m is number => m !== null);
    if (amounts.length === 0) continue;
    const value = amounts[amounts.length - 1];
    const f = folded[i];
    if (subtotal === null && /SUB[\s-]?TOTAL|VALOR\s+SUB/.test(f))
      subtotal = value;
    else if (fee === null && FEE_RE.test(f) && !/TOTAL/.test(f)) fee = value;
    else if (discount === null && DISCOUNT_RE.test(f)) discount = value;
    else if (
      total === null &&
      /(^|\s)TOTAL\b|AMOUNT\s+DUE/.test(f) &&
      !/QTD|ITENS/.test(f)
    )
      total = value;
  }

  // Conferência: a soma dos itens deve bater com o que a nota imprime.
  const sum = items.reduce((acc, item) => acc + item.totalCents, 0);
  const money = (cents: number) =>
    `R$ ${(cents / 100).toFixed(2).replace(".", ",")}`;
  if (items.length === 0) {
    warnings.push("Nenhum item foi reconhecido. Digite os itens manualmente.");
  } else if (subtotal !== null && sum !== subtotal) {
    warnings.push(
      `A soma dos itens (${money(sum)}) não bate com o subtotal da nota (${money(subtotal)}). Confira os valores.`,
    );
  } else if (
    subtotal === null &&
    total !== null &&
    fee === null &&
    sum !== total
  ) {
    warnings.push(
      `A soma dos itens (${money(sum)}) não bate com o total da nota (${money(total)}). Confira os valores.`,
    );
  } else if (
    subtotal === null &&
    total !== null &&
    fee !== null &&
    sum + fee !== total
  ) {
    warnings.push(
      `Itens + taxa (${money(sum + fee)}) não batem com o total da nota (${money(total)}). Confira os valores.`,
    );
  }
  if (subtotal !== null && total !== null && fee === null && total > subtotal) {
    warnings.push(
      `O total da nota é ${money(total - subtotal)} maior que o subtotal: pode haver uma taxa que não foi reconhecida.`,
    );
  }
  if (
    subtotal !== null &&
    fee !== null &&
    total !== null &&
    subtotal + fee !== total
  ) {
    warnings.push(
      `Subtotal + taxa (${money(subtotal + fee)}) não batem com o total da nota (${money(total)}).`,
    );
  }
  if (items.some((i) => i.confidence === "low")) {
    warnings.push(
      "Alguns itens estão marcados como incertos. Confira nome, quantidade e valor.",
    );
  }

  return {
    restaurant: findRestaurant(lines, summaryIdx),
    date: findDate(lines),
    items,
    subtotalCents: subtotal,
    feeCents: fee,
    discountCents: discount,
    totalCents: total,
    warnings,
  };
}

/** Do resultado do OCR (com posições) ao recibo interpretado. */
export function parseReceiptFromOcr(ocr: OcrResult): ParsedReceipt {
  return parseReceiptRows(rowsFromOcr(ocr));
}
