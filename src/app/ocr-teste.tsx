//tela de teste da leitura da nota: mostra o que o OCR enxerga e como o app interpreta
import { recognizeText } from "@infinitered/react-native-mlkit-text-recognition";
import { manipulateAsync, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import * as ExpoRouter from "expo-router";
import { useState } from "react";
import {
  Alert,
  Image,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { formatCents } from "../lib/money";
import {
  parseReceiptFromOcr,
  rowsFromOcr,
  type OcrResult,
  type ParsedReceipt,
} from "../ocr";
import { Button } from "../ui/Button";
import { Screen } from "../ui/Screen";
import { colors, radius, spacing, text } from "../ui/theme";

//lado maior da foto enviada ao OCR (fotos maiores são reduzidas)
const MAX_WIDTH = 1800;

interface Reading {
  uri: string;
  width: number;
  height: number;
  ocr: OcrResult;
  rows: string[];
  parsed: ParsedReceipt;
  ms: number;
}

//transforma erro em mensagem
function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

//tela de teste do OCR
export default function OcrTest() {
  const router = ExpoRouter.useRouter();
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState<Reading | null>(null);

  //reduz a foto, lê o texto e interpreta
  const process = async (asset: ImagePicker.ImagePickerAsset) => {
    const started = Date.now();
    const resized = await manipulateAsync(
      asset.uri,
      asset.width > MAX_WIDTH ? [{ resize: { width: MAX_WIDTH } }] : [],
      { compress: 0.9, format: SaveFormat.JPEG },
    );
    const ocr = (await recognizeText(resized.uri)) as OcrResult;
    setReading({
      uri: resized.uri,
      width: resized.width,
      height: resized.height,
      ocr,
      rows: rowsFromOcr(ocr),
      parsed: parseReceiptFromOcr(ocr),
      ms: Date.now() - started,
    });
  };

  //escolher a origem da foto
  const pick = async (source: "camera" | "library") => {
    if (busy) return;
    setBusy(true);
    try {
      if (source === "camera") {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          Alert.alert(
            "Câmera bloqueada",
            "Libere a câmera nas configurações do Android para fotografar a nota.",
          );
          return;
        }
      }
      const options: ImagePicker.ImagePickerOptions = {
        mediaTypes: ["images"],
        quality: 1,
      };
      const result =
        source === "camera"
          ? await ImagePicker.launchCameraAsync(options)
          : await ImagePicker.launchImageLibraryAsync(options);
      if (result.canceled || result.assets.length === 0) return;
      await process(result.assets[0]);
    } catch (error) {
      Alert.alert("Não foi possível ler a nota", messageOf(error));
    } finally {
      setBusy(false);
    }
  };

  //enviar os dados brutos (para calibrar o interpretador)
  const share = async () => {
    if (!reading) return;
    const compact = reading.ocr.blocks.map((block) =>
      block.lines.map((l) => [
        l.text,
        Math.round(l.frame.left),
        Math.round(l.frame.top),
        Math.round(l.frame.right),
        Math.round(l.frame.bottom),
      ]),
    );
    await Share.share({
      message: JSON.stringify(
        {
          image: { width: reading.width, height: reading.height },
          lines: compact,
          rows: reading.rows,
          parsed: reading.parsed,
        },
        null,
        1,
      ),
    });
  };

  const parsed = reading?.parsed;

  //interface
  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={text.title}>Teste da leitura</Text>
        <Text style={text.caption}>
          Fotografe a nota com ela esticada, bem iluminada e sem sombra. Aqui
          você vê o que o OCR leu e como o app interpretou.
        </Text>

        <View style={styles.actions}>
          <Button
            title={busy ? "Lendo..." : "Tirar foto da nota"}
            onPress={() => pick("camera")}
            disabled={busy}
          />
          <Button
            title="Escolher da galeria"
            variant="secondary"
            onPress={() => pick("library")}
            disabled={busy}
          />
        </View>

        {reading && parsed && (
          <>
            <Image
              source={{ uri: reading.uri }}
              style={styles.photo}
              resizeMode="contain"
              accessibilityLabel="Foto da nota"
            />
            <Text style={text.caption}>
              {reading.width}×{reading.height} · leitura em {reading.ms} ms ·{" "}
              {reading.rows.length} linhas
            </Text>

            <View style={styles.card}>
              <Text style={text.heading}>Como o app interpretou</Text>
              <Text style={text.body}>
                Restaurante: {parsed.restaurant ?? "não identificado"}
              </Text>
              <Text style={text.body}>
                Data: {parsed.date ?? "não identificada"}
              </Text>
              {parsed.items.map((item, i) => (
                <View key={`${i}-${item.name}`} style={styles.itemRow}>
                  <Text
                    style={[
                      text.body,
                      styles.itemName,
                      item.confidence === "low" && styles.low,
                    ]}
                    numberOfLines={2}
                  >
                    {item.confidence === "low" ? "⚠ " : ""}
                    {item.name}
                    {item.quantity !== 1 ? `  (${item.quantity})` : ""}
                  </Text>
                  <Text style={styles.itemValue}>
                    {formatCents(item.totalCents)}
                  </Text>
                </View>
              ))}
              <Text style={text.body}>
                Subtotal:{" "}
                {parsed.subtotalCents === null
                  ? "não encontrado"
                  : formatCents(parsed.subtotalCents)}
              </Text>
              <Text style={text.body}>
                Taxa:{" "}
                {parsed.feeCents === null
                  ? "não encontrada"
                  : formatCents(parsed.feeCents)}
              </Text>
              <Text style={text.body}>
                Total:{" "}
                {parsed.totalCents === null
                  ? "não encontrado"
                  : formatCents(parsed.totalCents)}
              </Text>
              {parsed.warnings.map((warning) => (
                <Text key={warning} style={styles.warning}>
                  {warning}
                </Text>
              ))}
            </View>

            <View style={styles.card}>
              <Text style={text.heading}>Texto lido, linha a linha</Text>
              {reading.rows.map((row, i) => (
                <Text key={i} style={styles.row} selectable>
                  {String(i + 1).padStart(2, "0")} {row}
                </Text>
              ))}
            </View>

            <Button
              title="Compartilhar os dados da leitura"
              variant="secondary"
              onPress={share}
            />
          </>
        )}

        <Button
          title="Voltar"
          variant="secondary"
          onPress={() => router.back()}
        />
      </ScrollView>
    </Screen>
  );
}

//estilo
const styles = StyleSheet.create({
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl },
  actions: { gap: spacing.sm },
  photo: {
    width: "100%",
    height: 280,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  card: {
    gap: spacing.sm,
    padding: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
  },
  itemRow: { flexDirection: "row", gap: spacing.md, alignItems: "flex-start" },
  itemName: { flex: 1 },
  itemValue: { fontSize: 16, fontWeight: "600", color: colors.text },
  low: { color: colors.warning },
  warning: { fontSize: 13, color: colors.warning, fontWeight: "600" },
  row: { fontSize: 12, fontFamily: "monospace", color: colors.text },
});
