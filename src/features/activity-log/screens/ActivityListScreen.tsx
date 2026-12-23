import type { ReactNode } from 'react';
import { useCallback, useEffect, useState } from "react";
import { View, FlatList, ActivityIndicator, Alert, Image } from "react-native";
import { AppCard, AppText, AppButton } from "../../../components";
import Clock from "lucide-react-native/icons/clock";
import Pencil from "lucide-react-native/icons/pencil";
import Trash2 from "lucide-react-native/icons/trash-2";
import { COLORS, RADIUS, SPACING, useAppTheme } from "../../../theme";
import { Meadow } from "../../../components/common/Meadow";
import { activityRepo, Activity } from "../activityRepo";
import { ACTIVITY_TYPE_LABELS, ACTIVITY_SOURCE_LABELS } from "../activitySchema";
import { formatTime, formatMinutes } from "../../../utils/format";

export default function ActivityListScreen({ header, onEdit }: { header?: ReactNode; onEdit?: (a: Activity) => void }) {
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
        {header}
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
          {header}
          {/* Khi chưa tải được dữ liệu, tránh để người dùng hiểu nhầm là đã ghi 0 phút. */}
          {(!error || items.length > 0) && (
            <AppCard tone="mint" style={{
              flexDirection: "row", alignItems: "center", gap: SPACING.md,
              overflow: "hidden",
            }}>
              <View pointerEvents="none" style={{ position: "absolute", bottom: 0, left: 0, right: 0, height: 30 }}>
                <Meadow />
              </View>
              <View style={{ flex: 1, gap: SPACING.xs, marginBottom: SPACING.lg }}>
                <AppText variant="bodySmall" weight="600" color={COLORS.emerald}>
                  Vận động hôm nay
                </AppText>
                <AppText variant="heading" weight="bold" color={COLORS.primary}>
                  {formatMinutes(total)}
                </AppText>
                <AppText variant="bodySmall" weight="600" color={COLORS.textSecondary}>
                  {items.length} lần ghi
                </AppText>
              </View>
              <Image
                source={require("../../../../assets/brand/icon.png")}
                accessible={false}
                style={{ width: 72, height: 72, borderRadius: RADIUS.xl, marginBottom: SPACING.lg }}
              />
            </AppCard>
          )}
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
      renderItem={({ item, index }) => (
        <View style={{ flexDirection: "row", gap: SPACING.sm }}>
          {/* Đường nối dừng ở chấm tròn của bản ghi cuối cùng. */}
          <View style={{ alignItems: "center", width: 12 }}>
            <View style={{ height: 24, width: 2, backgroundColor: index ? COLORS.divider : "transparent" }} />
            <View style={{
              width: 12, height: 12, borderRadius: RADIUS.full,
              borderWidth: 2, borderColor: COLORS.emerald, backgroundColor: COLORS.primarySoft,
            }} />
            {index < items.length - 1 && <View style={{ flex: 1, width: 2, backgroundColor: COLORS.divider }} />}
          </View>
          <AppCard padding={SPACING.md} style={{ flex: 1, gap: SPACING.sm }}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: SPACING.sm }}>
              <View style={{
                flexDirection: "row", alignItems: "center", gap: SPACING.xs,
                backgroundColor: COLORS.warningLight, borderRadius: RADIUS.full,
                paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs,
              }}>
                <Clock size={16} color={COLORS.warning} accessible={false} />
                <AppText variant="bodySmall" weight="600" color={COLORS.warning}>
                  Lúc {formatTime(item.occurredAt)}
                </AppText>
              </View>
              <AppText variant="title" weight="bold">{item.durationMinutes} phút</AppText>
            </View>
            <AppText weight="600">{ACTIVITY_TYPE_LABELS[item.activityType]}</AppText>
            <AppText variant="bodySmall" color={COLORS.textSecondary}>Nguồn: {ACTIVITY_SOURCE_LABELS[item.source]}</AppText>
            {item.note ? <AppText color={COLORS.textSecondary}>{item.note}</AppText> : null}
            <View style={{ flexDirection: "row", gap: SPACING.sm }}>
              <AppButton
                title="Sửa"
                icon={responsive.useTwoColumnRow ? Pencil : undefined}
                variant="outline"
                onPress={() => onEdit?.(item)}
                style={{ flex: 1, paddingHorizontal: SPACING.xs, minHeight: 48, borderColor: COLORS.divider }}
              />
              <AppButton
                title="Xóa"
                icon={responsive.useTwoColumnRow ? Trash2 : undefined}
                variant="softDanger"
                onPress={() => confirmRemove(item)}
                style={{ flex: 1, paddingHorizontal: SPACING.xs, minHeight: 48 }}
              />
            </View>
          </AppCard>
        </View>
      )}
    />
  );
}
