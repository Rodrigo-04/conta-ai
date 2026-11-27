//layout de navegação de conta

import { colors } from "@/ui/theme";
import { Stack } from "expo-router";

//padroniza cabeçalho e voltar em todas as telas
export default function AccountLayout() {
  return (
    <Stack
      screenOptions={{
        headerShadowVisible: false,
        headerStyle: { backgroundColor: colors.background },
        headerTintColor: colors.text,
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Screen name="itens" options={{ title: "Itens da conta" }} />
      <Stack.Screen name="pessoas" options={{ title: "Pessoas da conta" }} />
      <Stack.Screen
        name="atribuicao"
        options={{ title: "Quem consumiu o quê" }}
      />
      <Stack.Screen name="taxa" options={{ title: "Taxa de serviço" }} />
      <Stack.Screen name="resultado" options={{ title: "Resultado" }} />
    </Stack>
  );
}
