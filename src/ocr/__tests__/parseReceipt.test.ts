import { parseReceiptRows } from "../parseReceipt";

/*
 * Os textos abaixo são a TRANSCRIÇÃO (feita a olho) das 6 fotos de notas enviadas.
 * Não são a saída real do OCR: a leitura da imagem só se vê no celular. Quando houver saída real,
 * ela entra aqui como novo caso de teste.
 */

// 1) NFC-e (buffet a peso): quantidade com 3 casas, "350MLUNID" colado, sem taxa
const NFCE_BUFFET = [
  "RESTAURANTE E BAR 14 BIS LTDA",
  "CNPJ: 27.721.265/0001-35 IE: 81369704",
  "PRC SENADOR SALGADO FILHO S/N, 1",
  "CENTRO- RIO DE JANEIRO, RJ",
  "DANFE NFC-e - Documento Auxiliar da Nota Fiscal de",
  "Consumidor Eletronica",
  "Nao permite aproveitamento de credito de ICMS",
  "Codigo Descricao Un Qtd Vl.Un Vl.Tot",
  "25000 BUFFET A PESO UNID 0,378 86,00 32,50",
  "12002 COCA-ZERO LT 350MLUNID 1,000 7,00 7,00",
  "25000 BUFFET A PESO UNID 0,388 86,00 33,36",
  "Qtd. Total de Itens 3",
  "Valor Sub-Total R$ 72,86",
  "Valor Total R$ 72,86",
  "Cartao de Credito 72,86",
  "EMISSAO NORMAL",
  "Numero:000020646 Serie:000 Dt.Emi.:24/10/2015 13:04:27",
];

// 2) Cupom fiscal (ECF): nº do item + código longo, "1UN" e "F1" colados, pagamento em 2 cartões
const CUPOM_ECF = [
  "F E BERTINO MACIEL RESTAURANTE ME",
  "ROD RIO SANTOS,421 KM 421",
  "CNPJ:12.647.367/0001-80",
  "12/02/2017 16:12:58 ECF:007965 COO:021707",
  "CUPOM FISCAL",
  "ITEM CODIGO DESCRICAO QTD UN VL UNIT(R$) ST VL ITEM(R$)",
  "001 0000000000024 AGUA COM GAS 1UN F1 4,00",
  "002 0000000000986 RISOTTO AL MARE 1UN F1 50,00",
  "003 0000000001312 MEDALHAO GORGONZO 1UN F1 68,00",
  "004 0000000001351 MOQUECA CAPIXABA 1UN F1 150,00",
  "TOTAL R$ 272,00",
  "CARTAO 136,00",
  "CARTAO 136,00",
  "SOMA 272,00",
];
// (a mesma nota se a coluna do valor unitário também for impressa)
const CUPOM_ECF_COM_UNITARIO = CUPOM_ECF.map((l) =>
  l.replace(/1UN F1 (\d+,\d{2})$/, "1UN $1 F1 $1"),
);

// 4) Conferência de mesa: sem quantidade na maioria, "2UN X 7,00" dentro da linha, taxa de serviço
const CONFERENCIA = [
  "AT THE STREETS GASTRONOMIA LTDA",
  "CONFERENCIA DE CONTA",
  "AGUARDE A EMISSAO DO CUPOM FISCAL",
  "SOLICITANTE: 2- EAT",
  "CONTA(S): 8",
  "ULT CMD: 11/09/2019 23:40:22 - ATD: 2- EAT",
  "PRODUTO QTD X V.UNT TOTAL",
  "BILLY 32,00",
  "MESTRE CHURRASQUEIRO 34,00",
  "REFRIGERANTE LATA 2UN X 7,00 14,00",
  "SUB-TOTAL: 80,00",
  "TAXA SERVICO: 8,00",
  "TOTAL GERAL: 88,00",
  "AGUARDE A EMISSAO DO CUPOM FISCAL",
];

// 5) Relatório gerencial: o valor de um item ("1 19,00 19,00") fica ANTES do nome ("0622 KOBITO"),
//    com "NAO E DOCUMENTO FISCAL" no meio. Taxa de serviço com "ç" perdido pelo OCR.
const GERENCIAL = [
  "MISAKI RESTAURANTE",
  "CNPJ: 10.903.377/0001-04",
  "06/08/2017 22:44:43",
  "RELATORIO GERENCIAL",
  "MESA: 012 (540.149.280)",
  "NAO E DOCUMENTO FISCAL",
  "Unidade....: MISAKI",
  "Produto QDE Pre o Pr o total",
  "0059 AGUA SEM GAS 5 5,90 29,50",
  "0069 AGUA COM GAS 5 5,90 29,50",
  "0409 EBISHINJYO DE CAMARA 2 25,00 50,00",
  "1 19,00 19,00",
  "NAO E DOCUMENTO FISCAL",
  "0622 KOBITO",
  "0623 KAWA 1 22,00 22,00",
  "0815 PETIT GATEAU 1 24,00 24,00",
  "0962 COMB MORIWASE ESP 1 136,00 136,00",
  "1046 COMB SENSESHON 1 159,00 159,00",
  "1155 FILE YAKISSOBA 1 62,00 62,00",
  "2059 FESTIVAL DO ESPUMANT 6 29,00 174,00",
  "NAO E DOCUMENTO FISCAL",
  "SubTotal: = R$ 705,00",
  "NAO E DOCUMENTO FISCAL",
  "Taxa de Servi o: + R$ 70,50",
  "Total: = R$ 775,50",
];

// 6) Cupom fiscal com item em duas linhas, ruído "#...#", nome que quebra de linha e "ACRESCIMO"
const CUPOM_DUAS_LINHAS = [
  "BOA PIZZARIA E RESTAURANTE LTDA",
  "RUA PROF. AZARIAS RIBEIRO, 63 - CENTRO",
  "CNPJ: 09.037.553/0001-93",
  "09/11/2018 23:25:26 CCF:015333 COO:028762",
  "CUPOM FISCAL",
  "ITEM CODIGO DESCRICAO",
  "QTD. UN. VL UNIT R$ ST VL ITEM R$",
  "1 734 OMELETE",
  "1 UN X 16,00 Te 16,00",
  "2 279 RODIZIO",
  "6 UN X 35,00 F1 210,00",
  "3 520 #0302300#2203.00#CERVEJA JOIA MESQUITA PREMI",
  "UM",
  "1 UN X 19,00 Te 19,00",
  "4 520 #0302300#2203.00#CERVEJA JOIA MESQUITA PREMI",
  "UM",
  "1 UN X 19,00 Te 19,00",
  "SUBTOTAL R$ 264,00",
  "ACRESCIMO 26,40",
  "TOTAL R$ 290,40",
  "Dinheiro 290,40",
];

const summary = (r: ReturnType<typeof parseReceiptRows>) =>
  r.items.map((i) => [i.name, i.quantity, i.unitCents, i.totalCents] as const);

describe("nota 1: NFC-e de buffet a peso", () => {
  const r = parseReceiptRows(NFCE_BUFFET);
  it("lê itens, quantidades fracionadas e o nome sem o 'UNID' colado", () => {
    expect(summary(r)).toEqual([
      ["BUFFET A PESO", 0.378, 8600, 3250],
      ["COCA-ZERO LT 350ML", 1, 700, 700],
      ["BUFFET A PESO", 0.388, 8600, 3336],
    ]);
    expect(r.items.every((i) => i.confidence === "high")).toBe(true);
  });
  it("lê subtotal, total, data e restaurante; sem taxa e sem avisos", () => {
    expect(r).toMatchObject({
      subtotalCents: 7286,
      totalCents: 7286,
      feeCents: null,
      date: "2015-10-24",
    });
    expect(r.restaurant).toBe("Restaurante e Bar 14 Bis");
    expect(r.warnings).toEqual([]);
  });
});

describe("nota 2: cupom fiscal (ECF)", () => {
  it.each([
    ["só o valor do item", CUPOM_ECF],
    ["com valor unitário e do item", CUPOM_ECF_COM_UNITARIO],
  ])(
    "lê os 4 itens (%s) e ignora o pagamento em dois cartões",
    (_label, rows) => {
      const r = parseReceiptRows(rows);
      expect(r.items.map((i) => [i.name, i.quantity, i.totalCents])).toEqual([
        ["AGUA COM GAS", 1, 400],
        ["RISOTTO AL MARE", 1, 5000],
        ["MEDALHAO GORGONZO", 1, 6800],
        ["MOQUECA CAPIXABA", 1, 15000],
      ]);
      expect(r).toMatchObject({
        totalCents: 27200,
        subtotalCents: null,
        feeCents: null,
        date: "2017-02-12",
      });
      expect(r.warnings).toEqual([]);
    },
  );
});

describe("nota 4: conferência de mesa", () => {
  const r = parseReceiptRows(CONFERENCIA);
  it("lê itens sem quantidade (1) e com '2UN X 7,00'", () => {
    expect(summary(r)).toEqual([
      ["BILLY", 1, null, 3200],
      ["MESTRE CHURRASQUEIRO", 1, null, 3400],
      ["REFRIGERANTE LATA", 2, 700, 1400],
    ]);
  });
  it("lê subtotal, taxa de serviço (10%) e total geral", () => {
    expect(r).toMatchObject({
      subtotalCents: 8000,
      feeCents: 800,
      totalCents: 8800,
      date: "2019-09-11",
    });
    expect(r.warnings).toEqual([]);
  });
});

describe("nota 5: relatório gerencial (colunas e valor antes do nome)", () => {
  const r = parseReceiptRows(GERENCIAL);
  it("lê os 10 itens, inclusive o que veio com o valor numa linha anterior ao nome", () => {
    expect(summary(r)).toEqual([
      ["AGUA SEM GAS", 5, 590, 2950],
      ["AGUA COM GAS", 5, 590, 2950],
      ["EBISHINJYO DE CAMARA", 2, 2500, 5000],
      ["KOBITO", 1, 1900, 1900],
      ["KAWA", 1, 2200, 2200],
      ["PETIT GATEAU", 1, 2400, 2400],
      ["COMB MORIWASE ESP", 1, 13600, 13600],
      ["COMB SENSESHON", 1, 15900, 15900],
      ["FILE YAKISSOBA", 1, 6200, 6200],
      ["FESTIVAL DO ESPUMANT", 6, 2900, 17400],
    ]);
  });
  it("a soma bate com o subtotal impresso; reconhece a taxa mesmo com o 'ç' perdido", () => {
    expect(r).toMatchObject({
      subtotalCents: 70500,
      feeCents: 7050,
      totalCents: 77550,
      date: "2017-08-06",
    });
    expect(r.items.reduce((s, i) => s + i.totalCents, 0)).toBe(70500);
    expect(r.warnings).toEqual([]);
  });
  it("nota inclinada: nomes todos juntos e valores todos juntos são casados pela ordem", () => {
    const names = GERENCIAL.slice(8, 20).filter((l) => /^\d{4} [A-Z]/.test(l));
    const rows = names.map((l) =>
      l.replace(/ \d+ [\d,]+ [\d,]+$/, "").replace(/ \d+ [\d,]+ [\d,]+$/, ""),
    );
    const numbers = GERENCIAL.slice(8, 20)
      .filter((l) => /\d+ [\d,]+ [\d,]+$/.test(l))
      .map((l) => /(\d+ [\d,]+ [\d,]+)$/.exec(l)![1]);
    const tilted = [
      ...GERENCIAL.slice(0, 8),
      ...rows,
      ...numbers,
      ...GERENCIAL.slice(20),
    ];
    const t = parseReceiptRows(tilted);
    expect(summary(t)).toEqual(summary(r));
    expect(t.subtotalCents).toBe(70500);
  });
});

describe("nota 6: cupom fiscal com item em duas linhas", () => {
  const r = parseReceiptRows(CUPOM_DUAS_LINHAS);
  it("junta a linha do nome com a linha de quantidade × valor, e limpa o ruído do nome", () => {
    expect(summary(r)).toEqual([
      ["OMELETE", 1, 1600, 1600],
      ["RODIZIO", 6, 3500, 21000],
      ["CERVEJA JOIA MESQUITA PREMI UM", 1, 1900, 1900],
      ["CERVEJA JOIA MESQUITA PREMI UM", 1, 1900, 1900],
    ]);
  });
  it("lê 'ACRESCIMO' como a taxa e confere subtotal + taxa = total", () => {
    expect(r).toMatchObject({
      subtotalCents: 26400,
      feeCents: 2640,
      totalCents: 29040,
      date: "2018-11-09",
    });
    expect(r.warnings).toEqual([]);
  });
});

describe("nota 3 (estrangeira, ponto decimal): não quebra e lê quantidade antes do nome", () => {
  const r = parseReceiptRows([
    "Tax Invoice",
    "NUSRET GALLERIA RESTAURANT LTD",
    "Tbl 66/1 Chk 850 Gst 14",
    "5 Beef Carpaccio 1200.00",
    "2 Golden Ottoman 5500.00",
    "2 Golden Sirt 3 4500.00",
    "GOLDN SIRT 300GR",
    "1 OPEN FOOD 1125.00",
    "Amount Due 615065.00",
  ]);
  it("lê os itens e o total; a linha sem valor vira aviso", () => {
    expect(r.items.map((i) => [i.name, i.quantity, i.totalCents])).toEqual([
      ["Beef Carpaccio", 5, 120000],
      ["Golden Ottoman", 2, 550000],
      ["Golden Sirt 3", 2, 450000],
      ["OPEN FOOD", 1, 112500],
    ]);
    expect(r.totalCents).toBe(61506500);
    expect(r.warnings.join(" ")).toMatch(/GOLDN SIRT 300GR/);
  });
});

describe("robustez", () => {
  it("avisa quando a soma dos itens não bate com o subtotal (valor mal lido)", () => {
    const rows = CONFERENCIA.map((l) =>
      l.replace("MESTRE CHURRASQUEIRO 34,00", "MESTRE CHURRASQUEIRO 54,00"),
    );
    const r = parseReceiptRows(rows);
    expect(r.warnings.join(" ")).toMatch(/não bate com o subtotal/);
  });

  it("aceita o O do OCR no lugar do zero em valores", () => {
    const r = parseReceiptRows(
      CONFERENCIA.map((l) => l.replace("BILLY 32,00", "BILLY 32,OO")),
    );
    expect(r.items[0]).toMatchObject({ name: "BILLY", totalCents: 3200 });
  });

  it("avisa quando o total é maior que o subtotal e nenhuma taxa foi reconhecida", () => {
    const rows = CONFERENCIA.filter((l) => !l.startsWith("TAXA SERVICO"));
    const r = parseReceiptRows(rows);
    expect(r.feeCents).toBeNull();
    expect(r.warnings.join(" ")).toMatch(/pode haver uma taxa/);
  });

  it("texto sem itens avisa em vez de quebrar", () => {
    const r = parseReceiptRows(["alguma coisa", "sem nada de nota"]);
    expect(r.items).toEqual([]);
    expect(r.warnings.join(" ")).toMatch(/Nenhum item/);
    expect(parseReceiptRows([]).items).toEqual([]);
  });

  it("sem cabeçalho de colunas, ainda acha os itens", () => {
    const r = parseReceiptRows(
      CONFERENCIA.filter((l) => !l.startsWith("PRODUTO")),
    );
    expect(r.items).toHaveLength(3);
  });
});
