//tela de taxa de serviço, conferência com a nota e prévia da divisão
import * as ExpoRouter from "expo-router";
import { useCallback, useRef, useState } from "react";
import { Alert, ScrollView, StyleSheet, Text, View } from "react-native";
import {
  DEFAULT_SERVICE_PERCENT,
  reconcileReceipt,
  resolveServiceFee,
  sumCents,
  type FeeMode,
} from "../../../core";
import {
  loadAccountDetail,
  personLabel,
  updateAccount,
  type Account,
  type AccountDetail,
  type AccountPatch,
} from "../../../db";
import { useDb } from "../../../db/DatabaseProvider";
import { formatCents } from "../../../lib/money";
import { formatPercent, parsePercent } from "../../../lib/percent";
import { calculateAccount } from "../../../services";
import { Button } from "../../../ui/Button";
import { MoneyInput } from "../../../ui/MoneyInput";
import { Screen } from "../../../ui/Screen";
import { Segmented } from "../../../ui/Segmented";
import { StepFooter } from "../../../ui/StepFooter";
import { StepHeader } from "../../../ui/StepHeader";
import { TextField } from "../../../ui/TextField";
import { colors, radius, spacing, text } from "../../../ui/theme";

type FeeKind = "percent" | "amount" | "none";

//o que está na tela e vai para o banco de dados
interface Settings {
  kind: FeeKind;
  percentText: string;
  amountCents: number;
  feeMode: FeeMode;
  printedCents: number;
}

//transformar erro em mensagem
function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

//como a conta está gravada
function initialSetting(account: Account): Settings {
  return {
    kind:
      account.feeCents === null
        ? "percent"
        : account.feeCents === 0
          ? "none"
          : "amount",
    percentText: formatPercent(account.feePercent ?? DEFAULT_SERVICE_PERCENT),
    amountCents: account.feeCents ?? 0,
    feeMode: account.feeMode,
    printedCents: account.printedTotalCents ?? 0,
  };
}

//o que a tela mostra -> campos da conta
//(valor da nota mais que o percentual; 0 = sem taxa; percentual inválido não é gravado)
function toPatch(settings: Settings): AccountPatch {
  const patch: AccountPatch = {
    feeMode: settings.feeMode,
    printedTotalCents: settings.printedCents > 0 ? settings.printedCents : null,
  };
  if (settings.kind === "none") patch.feeCents = 0;
  else if (settings.kind === "amount") patch.feeCents = settings.amountCents;
  else {
    const percent = parsePercent(settings.percentText);
    if (percent !== null) {
      patch.feeCents = null;
      patch.feePercent = percent;
    }
  }
  return patch;
}

//passo de taxa
export default function FeeStep() {
  //conta
  const { id } = ExpoRouter.useLocalSearchParams<{ id: string }>();
  //banco de dados
  const db = useDb();
  //navegação
  const router = ExpoRouter.useRouter();

  const [detail, setDetail] = useState<AccountDetail | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const settingsRef = useRef<Settings | null>(null);
  const writes = useRef<Promise<void>>(Promise.resolve()); //fila de gravações

  //atualizar informações com o banco de dados
  //as configurações vêm do banco dedados na primeira carga
  const load = useCallback(async () => {
    const found = await loadAccountDetail(db, id);
    if (!found) return;
    setDetail(found);
    if (!settingsRef.current) {
      const first = initialSetting(found.account);
      settingsRef.current = first;
      setSettings(first);
    }
  }, [db, id]);

  //controlar foco da tela
  ExpoRouter.useFocusEffect(
    useCallback(() => {
      load().catch((error) =>
        console.error("Falha ao carregar a taxa: ", error),
      );
    }, [load]),
  );

  //mostrar as mudanças e gravar em ordem
  const change = (patch: Partial<Settings>) => {
    if (!settingsRef.current) return;
    const next = { ...settingsRef.current, ...patch };
    settingsRef.current = next;
    setSettings(next);
    const body = toPatch(next);
    writes.current = writes.current
      .then(() => updateAccount(db, id, body))
      .then(() => undefined)
      .catch((error) =>
        Alert.alert("Não foi possível salvar a taxa", messageOf(error)),
      );
  };

  if (!detail || !settings) {
    return (
      <Screen edges={["bottom", "left", "right"]}>
        <View style={styles.content}>
          <StepHeader step="Taxa" />
        </View>
      </Screen>
    );
  }

  //previa da conta
  const account: Account = { ...detail.account, ...toPatch(settings) };
  const calc = calculateAccount({ ...detail, account });
  const labels = new Map(detail.people.map((p) => [p.id, personLabel(p)]));

  //taxa e conferência com a nota
  const subtotal = sumCents(detail.items.map((i) => i.totalCents));
  const fee = resolveServiceFee(subtotal, {
    amountCents: account.feeCents,
    percent: account.feePercent,
  });
  const percent = parsePercent(settings.percentText);
  const check =
    settings.printedCents > 0
      ? reconcileReceipt({
          items: detail.items,
          feeCents: fee,
          printedTotalCents: settings.printedCents,
        })
      : null;

  //taxa extraida da nota (se a nota for maior que a soma dos itens.)
  const neededFee =
    check && !check.matches && settings.printedCents >= subtotal
      ? settings.printedCents - subtotal
      : null;

  //interface
  return (
    <Screen edges={["bottom", "left", "right"]}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <StepHeader step="Taxa" />

        <View style={styles.card}>
          <Text style={text.heading}>Taxa de serviço</Text>
          <Segmented<FeeKind>
            value={settings.kind}
            onChange={(kind) => change({ kind })}
            options={[
              { value: "percent", label: "Percentual" },
              { value: "amount", label: "Valor da nota" },
              { value: "none", label: "Sem taxa" },
            ]}
          />
          {settings.kind === "percent" && (
            <>
              <TextField
                label="Percentual (%)"
                value={settings.percentText}
                onChangeText={(percentText) => change({ percentText })}
                keyboardType="decimal-pad"
                selectTextOnFocus
              />
              {percent === null ? (
                <Text style={styles.error}>
                  Percentual inválido (ex.: 10 ou 12,5).
                </Text>
              ) : (
                <Text style={text.caption}>
                  = {formatCents(fee)} sobre os itens ({formatCents(subtotal)})
                </Text>
              )}
            </>
          )}
          {settings.kind === "amount" && (
            <View style={styles.field}>
              <Text style={text.caption}>Valor da taxa impresso na nota</Text>
              <MoneyInput
                value={settings.amountCents}
                onChangeCents={(amountCents) => change({ amountCents })}
                accessibilityLabel="Valor da taxa"
              />
            </View>
          )}
          {settings.kind === "none" && (
            <Text style={text.caption}>Nenhuma taxa será cobrada.</Text>
          )}
        </View>
        <View style={styles.card}>
          <Text style={text.heading}>Como dividir a taxa</Text>
          <Segmented<FeeMode>
            value={settings.feeMode}
            onChange={(feeMode) => change({ feeMode })}
            options={[
              { value: "equal", label: "Igual para todos" },
              { value: "proportional", label: "Proporcional ao consumo" },
            ]}
          />
          <Text style={text.caption}>
            {settings.feeMode === "equal"
              ? "Cada pessoa paga a mesma parte da taxa."
              : "Quem consumiu mais paga mais taxa, na mesma proporção."}
          </Text>
        </View>
        <View style={styles.card}>
          <Text style={text.heading}>Conferir com a nota (opcional)</Text>
          <View style={styles.field}>
            <Text style={text.caption}>Total impresso na nota</Text>
            <MoneyInput
              value={settings.printedCents}
              onChangeCents={(printedCents) => change({ printedCents })}
              accessibilityLabel="Total da nota"
            />
          </View>
          {check &&
            (check.matches ? (
              <Text style={styles.ok}>✓ Itens + taxa batem com a nota</Text>
            ) : (
              <>
                <Text style={styles.warn}>
                  Itens + taxa = {formatCents(check.expectedTotalCents)}, a nota
                  tem {formatCents(check.printedTotalCents)}. Diferença de{" "}
                  {formatCents(Math.abs(check.differenceCents))}
                  {check.differenceCents > 0
                    ? " a mais na nota."
                    : " a menos na nota."}
                </Text>
                {neededFee !== null && (
                  <Button
                    title={`User ${formatCents(neededFee)} como valor da taxa`}
                    variant="secondary"
                    onPress={() =>
                      change({ kind: "amount", amountCents: neededFee })
                    }
                  />
                )}
              </>
            ))}
        </View>
        <Text style={text.heading}>Prévia: quanto cada um paga</Text>
        {calc.status === "incomplete" ? (
          <View style={styles.card}>
            <Text style={text.body}>
              {calc.reason === "UNASSIGNED_ITEMS"
                ? "Há itens sem ninguém marcado. Volte à atribuição para ver a prévia."
                : calc.reason === "NO_PEOPLE"
                  ? "Adicione pessoas para ver a prévia."
                  : "Adicione itens para ver a prévia."}
            </Text>
            <Button
              title="Voltar"
              variant="secondary"
              onPress={() => router.back()}
            />
          </View>
        ) : (
          <View style={styles.table}>
            {calc.shares.map((share) => (
              <View key={share.personId} style={styles.row}>
                <View style={styles.rowName}>
                  <Text style={text.body} numberOfLines={1}>
                    {labels.get(share.personId)}
                  </Text>
                  {"itemsCents" in share && (
                    <Text style={text.caption}>
                      Itens {formatCents(share.itemsCents)} + taxa{" "}
                      {formatCents(share.feeCents)}
                    </Text>
                  )}
                </View>
                <Text style={styles.amount}>
                  {formatCents(share.totalCents)}
                </Text>
              </View>
            ))}
            <View style={styles.totalRow}>
              <View style={styles.rowName}>
                <Text style={text.heading}>Total</Text>
                <Text style={text.caption}>
                  Taxa {formatCents(calc.feeCents)}
                </Text>
              </View>
              <Text style={text.heading}>{formatCents(calc.totalCents)}</Text>
            </View>
          </View>
        )}
        {calc.status === "ok" && calc.remainderCents > 0 && (
          <Text style={text.caption}>
            Sobra de {formatCents(calc.remainderCents)} na divisão: no
            resultado, uma pessoa fica com ela (por sorteio ou escolha).
          </Text>
        )}
      </ScrollView>
      {/* passo para o resultado */}
      <StepFooter
        nextLabel="Próximo: Resultado"
        nextDisabled={
          calc.status !== "ok" ||
          (settings.kind == "percent" && percent === null)
        }
        onNext={async () => {
          await writes.current;
          router.push(`/conta/${id}/resultado`);
        }}
      />
    </Screen>
  );
}

//estilo
const styles = StyleSheet.create({
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl },
  card: {
    gap: spacing.md,
    padding: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
  },
  field: { gap: spacing.xs },
  error: { color: colors.danger, fontSize: 13 },
  ok: { color: colors.success, fontSize: 14, fontWeight: "600" },
  warn: { color: colors.warning, fontSize: 14, fontWeight: "600" },
  table: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  rowName: { flex: 1, gap: spacing.xs },
  amount: { fontSize: 16, fontWeight: "600", color: colors.text },
  totalRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
});
