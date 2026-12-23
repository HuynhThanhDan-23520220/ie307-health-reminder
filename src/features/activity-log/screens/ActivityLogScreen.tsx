import { useCallback, useEffect, useState } from "react";
import { Alert, Keyboard, View } from "react-native";
import { AppText, AppButton, ScreenContainer } from "../../../components";
import { COLORS, RADIUS, SPACING } from "../../../theme";
import { MainTabScreenProps } from "../../../app/navigation.types";
import AddActivityScreen from "./AddActivityScreen";
import EditActivityScreen from "./EditActivityScreen";
import ActivityListScreen from "./ActivityListScreen";
import { Activity } from "../activityRepo";
import { WaterLogScreen } from "../../water-log/WaterLogScreen";
import { FocusSessionListScreen } from "../../focus-session/FocusSessionListScreen";

export type ActivityLogScreenProps = MainTabScreenProps<"ActivityLogTab">;

type Props = ActivityLogScreenProps & {
  editingActivity?: Activity | null;
  onEditingActivityChange?: (activity: Activity | null) => void;
  onAddFormDirtyChange?: (dirty: boolean, discard?: () => void) => void;
};

export default function ActivityLogScreen({ navigation, route, editingActivity, onEditingActivityChange, onAddFormDirtyChange }: Props) {
  const prefillMinutes = route.params?.prefillMinutes;
  const prefillKey = JSON.stringify([prefillMinutes, route.params?.activityType, route.params?.quickEntryId]);
  const [tabState, setTabState] = useState<{ tab: "add" | "list" | "water" | "focus"; prefillKey: string }>(
    () => ({ tab: "add", prefillKey }),
  );
  // Khi mở lượt ghi nhanh mới, chọn form ngay trong lần render này.
  if (tabState.prefillKey !== prefillKey) {
    setTabState({
      tab: prefillMinutes !== undefined ? "add" : tabState.tab,
      prefillKey,
    });
  }
  const tab = tabState.tab;
  const setTab = useCallback((nextTab: "add" | "list" | "water" | "focus") => {
    setTabState({ tab: nextTab, prefillKey });
  }, [prefillKey]);
  const [addFormDirty, setAddFormDirty] = useState(false);
  const [addFormVersion, setAddFormVersion] = useState(0);
  const [internalEditing, setInternalEditing] = useState<Activity | null>(null);
  const controlled = editingActivity !== undefined;
  const editing = controlled ? editingActivity : internalEditing;
  const setEditing = onEditingActivityChange ?? setInternalEditing;

  const discardAddForm = useCallback((nextTab: "add" | "list" | "water" | "focus" = "add") => {
    navigation.setParams({ prefillMinutes: undefined, activityType: undefined, quickEntryId: undefined });
    setAddFormVersion((version) => version + 1);
    setAddFormDirty(false);
    onAddFormDirtyChange?.(false);
    setTab(nextTab);
  }, [navigation, onAddFormDirtyChange, setTab]);

  const handleAddFormDirtyChange = useCallback((dirty: boolean) => {
    setAddFormDirty(dirty);
    onAddFormDirtyChange?.(dirty, discardAddForm);
  }, [discardAddForm, onAddFormDirtyChange]);

  const showActivityList = (nextTab: "list" | "water" | "focus" = "list") => {
    if (!addFormDirty) {
      Keyboard.dismiss();
      setTab(nextTab);
      return;
    }

    Alert.alert(
      "Bạn đang ghi vận động",
      "Rời form sẽ bỏ nội dung chưa lưu. Bạn muốn tiếp tục không?",
      [
        { text: "Tiếp tục ghi", style: "cancel" },
        { text: "Bỏ nội dung", style: "destructive", onPress: () => discardAddForm(nextTab) },
      ],
    );
  };

  const showActivityEntry = () => {
    Keyboard.dismiss();
    setTab("add");
  };

  const openActivityForEdit = (activity: Activity) => {
    Keyboard.dismiss();
    setEditing(activity);
  };

  useEffect(() => {
    const unsubscribe = navigation.addListener("focus", () => setTab("add"));
    return unsubscribe;
  }, [navigation, setTab]);

  // Chừa đủ chỗ để nhãn dài có thể xuống dòng khi người dùng tăng cỡ chữ.
  const tabStyle = (active: boolean) => ({
    flex: 1,
    paddingHorizontal: SPACING.xs,
    borderRadius: RADIUS.md,
    borderColor: "transparent",
    backgroundColor: active ? COLORS.primary : "transparent",
  });

  return (
    <ScreenContainer scrollable={false} contentContainerStyle={{ flex: 1, minHeight: 0 }}>
      {editing ? (
        <View style={{ flex: 1 }}>
          <AppText
            variant="heading"
            weight="bold"
            accessibilityRole="header"
            style={{ marginBottom: SPACING.md }}
          >
            Sửa vận động
          </AppText>
          <EditActivityScreen
            activity={editing}
            onDone={() => {
              setEditing(null);
              setTab("list");
            }}
            onCancel={() => {
              setEditing(null);
            }}
          />
        </View>
      ) : (
        <View style={{ flex: 1 }}>
          <View style={{
            flexDirection: "row", padding: SPACING.xs, marginBottom: SPACING.md,
            backgroundColor: COLORS.surfaceMuted, borderRadius: RADIUS.xl,
          }}>
            <AppButton
              title="Ghi vận động"
              variant={tab === "add" ? "primary" : "outline"}
              onPress={showActivityEntry}
              style={tabStyle(tab === "add")}
            />
            <AppButton
              title="Nhật ký hôm nay"
              variant={tab === "list" ? "primary" : "outline"}
              onPress={() => showActivityList()}
              style={tabStyle(tab === "list")}
            />
          </View>
          <AppButton title="Nhật ký nước uống" variant={tab === "water" ? "primary" : "outline"} onPress={() => showActivityList("water")} style={{ marginBottom: SPACING.sm }}/>
          <AppButton title="Lịch sử tập trung" variant={tab === "focus" ? "primary" : "outline"} onPress={() => showActivityList("focus")} style={{ marginBottom: SPACING.sm }}/>

          {tab === "add" ? (
            <AddActivityScreen
              prefillMinutes={prefillMinutes}
              prefillKey={route.params?.quickEntryId}
              formKey={addFormVersion}
              prefillNote={route.params?.activityType === "stretch" ? "Vươn vai" : route.params?.activityType === "walk" ? "Đi bộ" : undefined}
              prefillType={route.params?.activityType === "stretch" ? "stretch" : route.params?.activityType === "walk" ? "walk" : route.params?.activityType === "stand" ? "standing" : "other"}
              onDirtyChange={handleAddFormDirtyChange}
              onDone={() => {
                setAddFormDirty(false);
                onAddFormDirtyChange?.(false, discardAddForm);
                navigation.setParams({ prefillMinutes: undefined, activityType: undefined, quickEntryId: undefined });
                setTab("list");
              }}
            />
          ) : tab === "water" ? <WaterLogScreen/> : tab === "focus" ? <FocusSessionListScreen/> : (
            <ActivityListScreen onEdit={openActivityForEdit} />
          )}
        </View>
      )}
    </ScreenContainer>
  );
}
