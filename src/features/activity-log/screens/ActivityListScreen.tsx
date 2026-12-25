import type { ReactNode } from 'react';
import { useEffect, useState } from "react";
import { View, FlatList, ActivityIndicator, Alert, Image, Pressable } from "react-native";
import { AppCard, AppText, AppButton } from "../../../components";
import Clock from "lucide-react-native/icons/clock";
import Pencil from "lucide-react-native/icons/pencil";
import Trash2 from "lucide-react-native/icons/trash-2";
import { COLORS, RADIUS, SPACING, useAppTheme } from "../../../theme";
import { Meadow } from "../../../components/common/Meadow";
import { activityRepo, Activity, ActivityHistoryPeriod } from "../activityRepo";
import { ACTIVITY_TYPE_LABELS, ACTIVITY_SOURCE_LABELS, ActivityType, activityTypeSchema } from "../activitySchema";
import { formatTime, formatMinutes } from "../../../utils/format";
import { useAuth } from "../../auth/hooks/useAuth";

export default function ActivityListScreen({ header, onEdit, updatedActivity }: { header?: ReactNode; onEdit?: (a: Activity) => void; updatedActivity?: Activity | null }) {
  const { responsive } = useAppTheme();
  const { user } = useAuth();
  const userId = user?.id;
  const [period, setPeriod] = useState<ActivityHistoryPeriod>("day");
  const [periodOffset, setPeriodOffset] = useState(0);
  const [typeFilter, setTypeFilter] = useState<ActivityType | "all">("all");
  const [revision, setRevision] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [result, setResult] = useState<{
    key: string; items: Activity[]; label: string;
  } | null>(null);

  const key = JSON.stringify([userId, period, periodOffset]);
  const current = result?.key === key ? result : null;
  const items = current?.items ?? [];
  const periodLabel = current?.label ?? "";
  const loading = !!userId && !current;
  const error = !userId ? "Đăng nhập để xem nhật ký vận động." : current && failure;

  // Kết quả làm mới đến muộn không được ghi đè kỳ hoặc tài khoản mới.
  useEffect(() => {
    if (!userId) return;
    let active = true;
    void activityRepo.listPeriod(userId, period, periodOffset)
      .then(({ items, label }) => {
        if (!active) return;
        setResult({ key, items, label });
        setFailure(null);
      })
      .catch((e) => {
        if (!active) return;
        setResult(previous => previous?.key === key ? previous : { key, items: [], label: "" });
        setFailure(e?.message ?? "Không tải được dữ liệu.");
      })
      .finally(() => { if (active) setRefreshing(false); });
    return () => { active = false; };
  }, [key, userId, period, periodOffset, revision]);

  const reload = (isRefresh = false) => {
    setRefreshing(isRefresh);
    if (!isRefresh) setResult(null);
    setFailure(null);
    setRevision(value => value + 1);
  };

  const currentItems = updatedActivity ? items.map(item => item.id === updatedActivity.id ? updatedActivity : item) : items;
  const visibleItems = typeFilter === "all" ? currentItems : currentItems.filter(item => item.activityType === typeFilter);
  const total = visibleItems.reduce((sum, item) => sum + item.durationMinutes, 0);
  const changePeriod = (next: ActivityHistoryPeriod) => {
    setPeriod(next);
    setPeriodOffset(0);
  };

  const confirmRemove = (a: Activity) => {
    Alert.alert("Xóa bản ghi?", `${a.durationMinutes} phút lúc ${formatTime(a.occurredAt)}`, [
      { text: "Hủy", style: "cancel" },
      {
        text: "Xóa", style: "destructive",
        onPress: async () => {
          try {
            await activityRepo.remove(a.id);
            setResult(current => current?.key === key ? { ...current, items: current.items.filter(item => item.id !== a.id) } : current);
          }
          catch (e: any) { setFailure(e?.message ?? "Không xóa được."); }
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

  return (
    <FlatList
      testID="activity-history"
      style={{ flex: 1 }}
      contentContainerStyle={{ paddingBottom: SPACING.xxxl }}
      showsVerticalScrollIndicator={false}
      data={visibleItems}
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
                  {period === "day" && periodOffset === 0 ? "Vận động hôm nay" : `Vận động · ${periodLabel}`}
                </AppText>
                <AppText variant="heading" weight="bold" color={COLORS.primary}>
                  {formatMinutes(total)}
                </AppText>
                <AppText variant="bodySmall" weight="600" color={COLORS.textSecondary}>
                  {visibleItems.length} lần ghi
                </AppText>
              </View>
              <Image
                source={require("../../../../assets/brand/icon.png")}
                accessible={false}
                style={{ width: 72, height: 72, borderRadius: RADIUS.xl, marginBottom: SPACING.lg }}
              />
            </AppCard>
          )}
          <View style={{ gap: SPACING.sm, marginTop: SPACING.sm }}>
            <AppText variant="bodySmall" weight="600" color={COLORS.textSecondary}>
              {period === "day" ? "Lọc theo ngày" : period === "week" ? "Lọc theo tuần" : "Lọc theo tháng"}
            </AppText>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACING.xs }}>
              {(["day", "week", "month"] as const).map(value => <AppButton key={value}
                title={value === "day" ? "Ngày" : value === "week" ? "Tuần" : "Tháng"}
                variant={period === value ? "primary" : "outline"} onPress={() => changePeriod(value)} />)}
            </View>
            <AppText variant="bodySmall" color={COLORS.textSecondary}>
              {periodLabel ? (period === "day" ? `Ngày ${periodLabel.slice(8, 10)}/${periodLabel.slice(5, 7)}/${periodLabel.slice(0, 4)}` : periodLabel) : ""}
            </AppText>
            <View style={{ flexDirection: "row", gap: SPACING.sm }}>
              <AppButton title="Trước" variant="outline" onPress={() => setPeriodOffset(value => value - 1)} style={{ flex: 1 }} />
              <AppButton title="Sau" variant="outline" disabled={periodOffset >= 0} onPress={() => setPeriodOffset(value => Math.min(0, value + 1))} style={{ flex: 1 }} />
              <AppButton title="Hiện tại" variant="outline" disabled={periodOffset === 0} onPress={() => setPeriodOffset(0)} style={{ flex: 1 }} />
            </View>
            <AppText variant="bodySmall" weight="600" color={COLORS.textSecondary}>Loại vận động</AppText>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACING.xs }}>
              <HistoryFilter label="Tất cả" active={typeFilter === "all"} onPress={() => setTypeFilter("all")} />
              {activityTypeSchema.options.map(value => <HistoryFilter key={value} label={ACTIVITY_TYPE_LABELS[value]}
                active={typeFilter === value} onPress={() => setTypeFilter(value)} />)}
            </View>
          </View>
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
            {typeFilter !== "all" && items.length > 0 ? "Không có bản ghi thuộc loại này." : period === "day" && periodOffset === 0 ? "Hôm nay bạn chưa ghi vận động nào." : "Khoảng thời gian này chưa có bản ghi vận động."}{"\n"}Sang tab Ghi vận động để thêm nhé!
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
            {index < visibleItems.length - 1 && <View style={{ flex: 1, width: 2, backgroundColor: COLORS.divider }} />}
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

function HistoryFilter({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityState={{ selected: active }} onPress={onPress}
    style={{ minHeight: 40, justifyContent: "center", borderRadius: RADIUS.full, paddingHorizontal: SPACING.md,
      borderWidth: 1, borderColor: active ? COLORS.primary : COLORS.divider,
      backgroundColor: active ? COLORS.primaryLight : COLORS.surface }}>
    <AppText variant="bodySmall" weight="600" color={active ? COLORS.primary : COLORS.textPrimary}>{label}</AppText>
  </Pressable>;
}
