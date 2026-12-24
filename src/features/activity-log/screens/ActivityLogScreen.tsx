import { useCallback, useEffect, useState } from "react";
import { Alert, Keyboard, Pressable, View } from "react-native";
import { AppText, ScreenContainer, ScreenHeading } from "../../../components";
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
  // Tab con được yêu cầu qua deep link (ví dụ Widget: littlesteps://log?tab=water).
  const linkTab = route.params?.tab;
  const prefillKey = JSON.stringify([prefillMinutes, route.params?.activityType, route.params?.quickEntryId, linkTab]);
  const [tabState, setTabState] = useState<{ tab: "add" | "list" | "water" | "focus"; prefillKey: string }>(
    () => ({ tab: prefillMinutes === undefined && linkTab ? linkTab : "add", prefillKey }),
  );
  // Khi mở lượt ghi nhanh mới hoặc deep link tới tab con, chọn đúng tab ngay trong lần render này.
  if (tabState.prefillKey !== prefillKey) {
    setTabState({
      tab: prefillMinutes !== undefined ? "add" : linkTab ?? tabState.tab,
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

  // Người dùng tự đổi tab thì bỏ tab con do deep link yêu cầu, để lần chạm Widget sau
  // (cùng link) vẫn được nhận là yêu cầu mới và chuyển đúng tab.
  const chooseTab = useCallback((nextTab: "add" | "list" | "water" | "focus") => {
    if (linkTab !== undefined) navigation.setParams({ tab: undefined });
    setTab(nextTab);
  }, [linkTab, navigation, setTab]);

  const discardAddForm = useCallback((nextTab: "add" | "list" | "water" | "focus" = "add") => {
    navigation.setParams({ prefillMinutes: undefined, activityType: undefined, quickEntryId: undefined, tab: undefined });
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
      chooseTab(nextTab);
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
    chooseTab("add");
  };

  const openActivityForEdit = (activity: Activity) => {
    Keyboard.dismiss();
    setEditing(activity);
  };

  useEffect(() => {
    // Mở tab Nhật ký: mặc định vào form ghi, trừ khi deep link (Widget) yêu cầu tab con.
    const unsubscribeFocus = navigation.addListener("focus", () => setTab(linkTab ?? "add"));
    // Rời tab thì bỏ yêu cầu của deep link, lần sau mở bình thường vẫn vào form ghi.
    const unsubscribeBlur = navigation.addListener("blur", () => {
      if (linkTab !== undefined) navigation.setParams({ tab: undefined });
    });
    return () => {
      unsubscribeFocus();
      unsubscribeBlur();
    };
  }, [linkTab, navigation, setTab]);

  const selector = (label: string, active: boolean, onPress: () => void, compact = false) => (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={{
        flex: 1, minHeight: 48, justifyContent: "center", alignItems: "center",
        paddingHorizontal: SPACING.xs, paddingVertical: SPACING.sm,
        borderRadius: RADIUS.md, backgroundColor: active ? COLORS.primary : "transparent",
      }}
    >
      <AppText variant={compact ? "bodySmall" : "body"} weight="600" align="center"
        color={active ? COLORS.textOnPrimary : COLORS.textPrimary}>{label}</AppText>
    </Pressable>
  );
  const header = (
    <View style={{ gap: SPACING.sm, marginBottom: SPACING.md }}>
      <ScreenHeading title="Nhật ký vận động" />
      <View style={{ flexDirection: "row", padding: SPACING.xs, backgroundColor: COLORS.surfaceMuted, borderRadius: RADIUS.xl }}>
        {selector("Ghi vận động", tab === "add", showActivityEntry)}
        {selector("Nhật ký hôm nay", tab !== "add", () => showActivityList())}
      </View>
      {tab !== "add" && (
        <View style={{ flexDirection: "row", gap: SPACING.xs, padding: SPACING.xs, backgroundColor: COLORS.surfaceMuted, borderRadius: RADIUS.lg }}>
          {selector("Vận động", tab === "list", () => showActivityList("list"), true)}
          {selector("Nước uống", tab === "water", () => showActivityList("water"), true)}
          {selector("Tập trung", tab === "focus", () => showActivityList("focus"), true)}
        </View>
      )}
    </View>
  );

  return (
    <ScreenContainer scrollable={false} contentContainerStyle={{ flex: 1, minHeight: 0 }}>
      {editing ? (
        <EditActivityScreen
          header={<View style={{ marginBottom: SPACING.md }}><ScreenHeading title="Nhật ký vận động" /><AppText variant="heading" weight="bold" accessibilityRole="header">Sửa vận động</AppText></View>}
          activity={editing}
          onDone={() => { setEditing(null); setTab("list"); }}
          onCancel={() => setEditing(null)}
        />
      ) : (
        <View style={{ flex: 1 }}>
          {tab === "add" ? (
            <AddActivityScreen
              header={header}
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
          ) : tab === "water" ? <WaterLogScreen header={header}/> : tab === "focus" ? <FocusSessionListScreen header={header}/> : (
            <ActivityListScreen header={header} onEdit={openActivityForEdit} />
          )}
        </View>
      )}
    </ScreenContainer>
  );
}
