//tela de resultado (fechamento)
import { applyRemainder, drawRemainderRecipient } from "@/core";
import {
    AccountDetail,
    Installment,
    loadAccountDetail,
    Person,
    personLabel,
    setInstallmentStatus,
    updateAccount,
} from "@/db";
import { useDb } from "@/db/DatabaseProvider";
import { formatCents } from "@/lib/money";
import { calculateAccount, finalizeAccount } from "@/services";
import { Button } from "@/ui/Button";
import { Screen } from "@/ui/Screen";
import { StepFooter } from "@/ui/StepFooter";
import { StepHeader } from "@/ui/StepHeader";
import { colors, radius, spacing, text } from "@/ui/theme";
import * as ExpoRouter from "expo-router";
import { useCallback, useState } from "react";
import {
    Alert,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    View,
} from "react-native";

//transformar erro em mensagem
function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

//step de resultado
export default function ResultadoStep() {
  //conta
  const { id } = ExpoRouter.useLocalSearchParams<{ id: string }>();
  //banco de dados
  const db = useDb();
  //navegação
  const router = ExpoRouter.useRouter();

  const [detail, setDetail] = useState<AccountDetail | null>(null);
  const [pick, setPick] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  //atualizar informações com o banco de dados
  const load = useCallback(async () => {
    setDetail(await loadAccountDetail(db, id));
  }, [db, id]);

  //controlar o foco da tela
  ExpoRouter.useFocusEffect(
    useCallback(() => {
      load().catch((error) =>
        console.error("Falaha ao carregar o resultado: ", error),
      );
    }, [load]),
  );

  //executar somente uma ação por vez
  const run = async (title: string, action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await action();
      await load();
    } catch (error) {
      Alert.alert(title, messageOf(error));
    } finally {
      setBusy(false);
    }
  };

  if (!detail) {
    return (
      <Screen edges={["bottom", "left", "right"]}>
        <View style={styles.content}>
          <StepHeader step="Resultado" />
        </View>
      </Screen>
    );
  }

  const { account, people, installments } = detail;
  const calc = calculateAccount(detail);

  //conta incompleta (não temos o que mostrar)
  if (calc.status === "incomplete") {
    return (
      <Screen edges={["bottom", "left", "right"]}>
        <ScrollView contentContainerStyle={styles.content}>
          <StepHeader step="Resultado" />
          <View style={styles.card}>
            <Text style={text.body}>
              {calc.reason === "NO_PEOPLE"
                ? "Adicione quem estava na mesa."
                : calc.reason === "NO_ITEMS" || calc.reason === "NO_TOTAL"
                  ? "Adicione os items da nota."
                  : "Há item sem ninguém marcado."}
            </Text>
            <Button
              title="Editar a conta"
              variant="secondary"
              onPress={() => router.push(`/conta/${id}/itens`)}
            />
          </View>
        </ScrollView>
        <StepFooter
          nextLabel="Voltar à lista"
          onNext={() => router.navigate("/")}
        />
      </Screen>
    );
  }

  //diferença de centavos e quem fica com ela
  const remainder = calc.remainderCents;
  const stored = account.drawDone ? account.remainderPersonId : null;
  const recipient =
    [pick, stored].find((pid) => pid && people.some((p) => p.id === pid)) ??
    null;
  const needsRecipient = remainder > 0 && recipient === null;
  const needsPayer = account.payerId === null;

  //valor final de cada pessoa (com a diferença. quando já definida)
  const amounts = new Map<string, number>();
  const parts = new Map<string, string>();
  const applied =
    recipient !== null
      ? applyRemainder(calc.shares, remainder, recipient)
      : null;
  for (const share of calc.shares) {
    const finalCents =
      applied?.find((a) => a.personId === share.personId)?.finalCents ??
      share.totalCents;
    amounts.set(share.personId, finalCents);
    if ("itemsCents" in share) {
      parts.set(
        share.personId,
        `Itens ${formatCents(share.itemsCents)} + taxa ${formatCents(share.feeCents)}`,
      );
    }
  }

  //a conta fecha quando os valores coincidem
  const installmentOf = (person: Person): Installment | undefined =>
    installments.find((i) => i.personId === person.id);
  const closed =
    installments.length > 0 &&
    installments.length === people.length &&
    !needsRecipient &&
    people.every((p) => installmentOf(p)?.amountCents === amounts.get(p.id));
  const outdated = installments.length > 0 && !closed;
  const pending = installments.filter((i) => i.status === "pending");

  //fechar ou atualizar conta
  const close = () =>
    run("Não foi possível fechar a conta", async () => {
      await finalizeAccount(db, id, {
        recipientId: remainder > 0 ? recipient : null,
      });
      setPick(null);
    });

  //escolher quem pagou
  const changePayer = (person: Person) =>
    run("Não foi possível marcar quem pagou", async () => {
      await updateAccount(db, id, { payerId: person.id });
      if (installments.length > 0 && !needsRecipient) {
        await finalizeAccount(db, id, {
          recipientId: remainder > 0 ? recipient : null,
        });
        setPick(null);
      }
    });

  //marcar pago ou pendente
  const toggledPaid = (installment: Installment) =>
    run("Não foi possível marcar quem pagou", async () => {
      await setInstallmentStatus(
        db,
        installment.id,
        installment.status === "paid" ? "pending" : "paid",
      );
    });

  //sorteio do valor restante
  const draw = () => setPick(drawRemainderRecipient(people.map((p) => p.id)));
  const recipientLabel = people.find((p) => p.id === recipient);

  //interface
  return (
    <Screen edges={["bottom", "left", "right"]}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <StepHeader step="Resultado" />
        <View
          style={[styles.status, closed ? styles.statusOk : styles.statusWarn]}
        >
          <Text style={closed ? styles.statusOkText : styles.statusWarnText}>
            {closed
              ? "✓ Conta fechada"
              : outdated
                ? "A divisão mudou desde o fechamento"
                : "Conta aberta"}
          </Text>
          <Text style={text.caption}>
            {closed
              ? pending.length === 0
                ? "✓ Tudo pago"
                : `Pendentes: ${pending.length} - ${formatCents(
                    pending.reduce((sum, i) => sum + i.amountCents, 0),
                  )}`
              : outdated
                ? "Atualize as cobranças para refletir os valores abaixo. Quem já pagou não paga novamente."
                : "Confira os valores, escolha quem pagou e feche a conta."}
          </Text>
        </View>

        {remainder > 0 && !closed && (
          <View style={styles.diffCard}>
            <Text style={text.heading}>
              Temos uma diferença de {formatCents(remainder)}
            </Text>
            <Text style={text.caption}>
              Os centavos não dividem igualmente. Uma pessoa fica com a
              diferença inteira.
            </Text>
            <Button
              title={recipient ? "Sortear de novo" : "Sortear"}
              variant="secondary"
              onPress={draw}
              disabled={busy}
            />
            <Text style={text.caption}>ou escolha uma pessoa:</Text>
            <View style={styles.chips}>
              {people.map((person) => {
                const on = person.id === recipient;
                return (
                  <Pressable
                    key={person.id}
                    onPress={() => setPick(person.id)}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                    accessibilityLabel={`Diferença para ${personLabel(person)}`}
                    style={[styles.chip, on && styles.chipOn]}
                  >
                    <Text style={[styles.chipText, on && styles.chipTextOn]}>
                      {personLabel(person)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            {recipientLabel && (
              <Text style={styles.okLine}>
                Fica com {personLabel(recipientLabel)}
              </Text>
            )}
          </View>
        )}
        {remainder > 0 && closed && recipientLabel && (
          <Text style={text.caption}>
            A diferença de {formatCents(remainder)} ficou com{" "}
            {personLabel(recipientLabel)}.
          </Text>
        )}

        <View style={styles.card}>
          <Text style={text.heading}>Quem pagou a conta?</Text>
          <View style={styles.chips}>
            {people.map((person) => {
              const on = person.id === account.payerId;
              return (
                <Pressable
                  key={person.id}
                  onPress={() => changePayer(person)}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  accessibilityLabel={`Pagador ${personLabel(person)}`}
                  style={[styles.chip, on && styles.chipOn]}
                >
                  <Text style={[styles.chipText, on && styles.chipTextOn]}>
                    {on ? "✓ " : ""}
                    {personLabel(person)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {needsPayer && (
            <Text style={styles.warnLine}>
              Escolha quem pagou para poder fechar a conta.
            </Text>
          )}
        </View>

        <Text style={text.heading}>Quanto cada um paga</Text>
        {people.map((person) => {
          const installment = closed ? installmentOf(person) : undefined;
          const isPayer = person.id === account.payerId;
          return (
            <View key={person.id} style={styles.personCard}>
              <View style={styles.personTop}>
                <View style={styles.personName}>
                  <Text style={text.body} numberOfLines={1}>
                    {personLabel(person)}
                  </Text>
                  {parts.has(person.id) && (
                    <Text style={text.caption}>{parts.get(person.id)}</Text>
                  )}
                  {person.id === recipient && remainder > 0 && (
                    <Text style={text.caption}>
                      inclui {formatCents(remainder)} da diferença
                    </Text>
                  )}
                </View>
                <Text style={styles.amount}>
                  {formatCents(amounts.get(person.id) ?? 0)}
                </Text>
              </View>
              {isPayer ? (
                <Text style={styles.payerTag}>Pagou a conta</Text>
              ) : (
                installment && (
                  <Pressable
                    onPress={() => toggledPaid(installment)}
                    disabled={busy}
                    accessibilityRole="button"
                    accessibilityLabel={`${personLabel(person)}: marcar como ${installment.status === "paid" ? "pendente" : "pago"}`}
                    style={[
                      styles.statusChip,
                      installment.status === "paid"
                        ? styles.paidChip
                        : styles.pendingChip,
                    ]}
                  >
                    <Text
                      style={
                        installment.status === "paid"
                          ? styles.paidText
                          : styles.pendingText
                      }
                    >
                      {installment.status === "paid" ? "✓ Pago" : "Pendente"}
                    </Text>
                  </Pressable>
                )
              )}
            </View>
          );
        })}

        {!closed && (
          <Button
            title={outdated ? "Atualizar cobranças" : "Fechar conta"}
            onPress={close}
            disabled={needsPayer || needsRecipient || busy}
          />
        )}
      </ScrollView>
      <StepFooter
        nextLabel="Voltar à lista"
        onNext={() => router.navigate("/")}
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
  status: { gap: spacing.xs, padding: spacing.md, borderRadius: radius.md },
  statusOk: { backgroundColor: colors.successSoft },
  statusWarn: { backgroundColor: colors.warningSoft },
  statusOkText: { fontSize: 15, fontWeight: "600", color: colors.success },
  statusWarnText: { fontSize: 15, fontWeight: "600", color: colors.warning },
  diffCard: {
    gap: spacing.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.warning,
    backgroundColor: colors.warningSoft,
    borderRadius: radius.lg,
  },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  chip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  chipOn: { backgroundColor: colors.successSoft, borderColor: colors.success },
  chipText: { fontSize: 14, color: colors.textMuted },
  chipTextOn: { color: colors.success, fontWeight: "600" },
  okLine: { fontSize: 14, fontWeight: "600", color: colors.success },
  warnLine: { fontSize: 13, fontWeight: "600", color: colors.warning },
  personCard: {
    gap: spacing.sm,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
  },
  personTop: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.md,
  },
  personName: { flex: 1, gap: spacing.xs },
  amount: { fontSize: 18, fontWeight: "700", color: colors.text },
  payerTag: { fontSize: 13, fontWeight: "600", color: colors.success },
  statusChip: {
    alignSelf: "flex-start",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  paidChip: {
    backgroundColor: colors.successSoft,
    borderColor: colors.success,
  },
  pendingChip: {
    backgroundColor: colors.warningSoft,
    borderColor: colors.warning,
  },
  paidText: { fontSize: 13, fontWeight: "600", color: colors.success },
  pendingText: { fontSize: 13, fontWeight: "600", color: colors.warning },
});
