import { useCallback, useEffect, useState } from "react";
import { View, FlatList, ActivityIndicator, Alert, Platform } from "react-native";
import { AppCard, AppText, AppButton } from "../../../components";
import { COLORS, SPACING, useAppTheme } from "../../../theme";
import { activityRepo, Activity } from "../activityRepo";
import { formatTime, formatMinutes } from "../../../utils/format";

const CLOCK_FONT_FAMILY = Platform.OS === "ios" ? "Menlo" : "monospace";

export default function ActivityListScreen({ onEdit }: { onEdit?: (a: Activity) => void }) {
  const { responsive } = useAppTheme();
  const [items, setItems] = useState<Activity[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    void activityRepo.list(start, end)
      .then(setItems)
      .catch((e) => setError(e?.message ?? "Không tải được dữ liệu."))
      .finally(() => {
        setLoading(false);
        setRefreshing(false);
      });
  }, []);

  useEffect(() => { load(); }, [load]);

  const reload = (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    load();
  };

  const confirmRemove = (a: Activity) => {
    Alert.alert("Xóa bản ghi?", `${a.durationMinutes} phút lúc ${formatTime(a.occurredAt)}`, [
      { text: "Hủy", style: "cancel" },
      {
        text: "Xóa", style: "destructive",
        onPress: async () => {
          try { await activityRepo.remove(a.id); reload(); }
          catch (e: any) { setError(e?.message ?? "Không xóa được."); }
        },
      },
    ]);
  };

  if (loading) {
    return (
      <View style={{ flex: 1 }}>
        <ActivityIndicator style={{ marginTop: 40 }} color={COLORS.primary} />
      </View>
    );
  }

  const total = items.reduce((s, i) => s + i.durationMinutes, 0);

  return (
    <FlatList
      style={{ flex: 1 }}
      contentContainerStyle={{ paddingBottom: SPACING.xxxl }}
      showsVerticalScrollIndicator={false}
      data={items}
      keyExtractor={(i) => i.id}
      onRefresh={() => reload(true)}
      refreshing={refreshing}
      ListHeaderComponent={
        <View>
          <AppCard borderColor={COLORS.border}>
            <AppText variant="caption" weight="bold" color={COLORS.textMuted}>
              HÔM NAY BẠN ĐÃ VẬN ĐỘNG
            </AppText>
            <AppText
              variant="hero"
              weight="bold"
              color={COLORS.textPrimary}
              style={{
                fontFamily: CLOCK_FONT_FAMILY,
                fontVariant: ["tabular-nums"],
                marginVertical: SPACING.xs,
              }}
            >
              {formatMinutes(total)}
            </AppText>
            <AppText variant="bodySmall" weight="600" color={COLORS.textSecondary}>
              {items.length} lần ghi
            </AppText>
          </AppCard>
          {error && (
            <AppCard backgroundColor={COLORS.dangerLight} borderColor={COLORS.danger} style={{ gap: SPACING.sm }}>
              <AppText color={COLORS.danger} weight="600">{error}</AppText>
              <AppButton title="Thử lại" variant="outline" onPress={() => reload()} />
            </AppCard>
          )}
        </View>
      }
      ListEmptyComponent={
        !error ? (
          <AppText color={COLORS.textSecondary} align="center" style={{ padding: SPACING.xxl }}>
            Hôm nay bạn chưa ghi vận động nào.{"\n"}Sang tab Ghi vận động để thêm nhé!
          </AppText>
        ) : undefined
      }
      renderItem={({ item }) => (
        <AppCard>
          <View
            style={{
              flexDirection: responsive.useTwoColumnRow ? "row" : "column",
              alignItems: responsive.useTwoColumnRow ? "center" : "stretch",
              gap: SPACING.md,
            }}
          >
            <View style={{ flex: 1, gap: SPACING.xs }}>
              <AppText variant="heading" weight="bold" color={COLORS.textPrimary}>
                {item.durationMinutes} phút
              </AppText>
              <AppText variant="bodySmall" color={COLORS.textSecondary}>
                Lúc {formatTime(item.occurredAt)}
              </AppText>
              {item.note ? <AppText color={COLORS.textPrimary}>{item.note}</AppText> : null}
            </View>
            <View style={{ flexDirection: "row", gap: SPACING.sm }}>
              <AppButton
                title="Sửa"
                variant="outline"
                onPress={() => onEdit?.(item)}
                style={{ minWidth: 80 }}
              />
              <AppButton
                title="Xóa"
                variant="danger"
                onPress={() => confirmRemove(item)}
                style={{ minWidth: 80 }}
              />
            </View>
          </View>
        </AppCard>
      )}
    />
  );
}
