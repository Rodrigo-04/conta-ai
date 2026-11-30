//tela de resultado (fechamento)
import { AccountDetail, loadAccountDetail } from "@/db";
import { useDb } from "@/db/DatabaseProvider";
import { calculateAccount } from "@/services";
import { Screen } from "@/ui/Screen";
import { StepHeader } from "@/ui/StepHeader";
import { colors, radius, spacing } from "@/ui/theme";
import * as ExpoRouter from "expo-router";
import { useCallback, useState } from "react";
import { Alert, StyleSheet, View } from "react-native";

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
