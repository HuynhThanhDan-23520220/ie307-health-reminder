import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Keyboard, Pressable, View } from "react-native";
import { AppText, ScreenContainer, ScreenHeading } from "../../../components";
import { COLORS, RADIUS, SPACING } from "../../../theme";
import { MainTabScreenProps } from "../../../app/navigation.types";
import AddActivityScreen from "./AddActivityScreen";
import EditActivityScreen from "./EditActivityScreen";
import ActivityListScreen from "./ActivityListScreen";
import { Activity } from "../activityRepo";
import { WaterLogScreen } from "../../water-log/WaterLogScreen";
import { FocusSessionEditor, FocusSessionListScreen } from "../../focus-session/FocusSessionListScreen";
import type { FocusSessionRow } from "../../focus-session/focusSessionRepo";

export type ActivityLogScreenProps = MainTabScreenProps<"ActivityLogTab">;

type Props = ActivityLogScreenProps & {
  editingActivity?: Activity | null;
  onEditingActivityChange?: (activity: Activity | null) => void;
  onAddFormDirtyChange?: (dirty: boolean, discard?: () => void) => void;
  onFocusEditChange?: (editing: boolean, discard?: () => void) => void;
};

export default function ActivityLogScreen({ navigation, route, editingActivity, onEditingActivityChange, onAddFormDirtyChange, onFocusEditChange }: Props) {
  const prefillMinutes = route.params?.prefillMinutes;
  const prefillKey = JSON.stringify([prefillMinutes, route.params?.activityType, route.params?.quickEntryId, route.params?.openWaterLog, route.params?.openWaterHistory]);
  const [tabState, setTabState] = useState<{ tab: "add" | "waterEntry" | "list" | "waterHistory" | "focus"; prefillKey: string }>(
    () => ({ tab: route.params?.openWaterHistory ? "waterHistory" : route.params?.openWaterLog ? "waterEntry" : "add", prefillKey }),
  );
  // Khi mở lượt ghi nhanh mới, chọn form ngay trong lần render này.
  if (tabState.prefillKey !== prefillKey) {
    setTabState({
      tab: route.params?.openWaterHistory ? "waterHistory" : route.params?.openWaterLog ? "waterEntry" : prefillMinutes !== undefined ? "add" : tabState.tab,
      prefillKey,
    });
  }
  const tab = tabState.tab;
  const setTab = useCallback((nextTab: "add" | "waterEntry" | "list" | "waterHistory" | "focus") => {
    setTabState({ tab: nextTab, prefillKey });
  }, [prefillKey]);
  const [addFormDirty, setAddFormDirty] = useState(false);
  const [waterFormDirty, setWaterFormDirty] = useState(false);
  const waterDirtySources = useRef({ entry: false, target: false });
  const [addFormVersion, setAddFormVersion] = useState(0);
  const [internalEditing, setInternalEditing] = useState<Activity | null>(null);
  const [updatedActivity, setUpdatedActivity] = useState<Activity | null>(null);
  const [editingFocus, setEditingFocus] = useState<FocusSessionRow | null>(null);
  const [updatedFocusSession, setUpdatedFocusSession] = useState<FocusSessionRow | null>(null);
  const controlled = editingActivity !== undefined;
  const editing = controlled ? editingActivity : internalEditing;
  const setEditing = onEditingActivityChange ?? setInternalEditing;
  const discardFocusEdit = useCallback(() => setEditingFocus(null), []);

  useEffect(() => {
    onFocusEditChange?.(editingFocus !== null, discardFocusEdit);
  }, [discardFocusEdit, editingFocus, onFocusEditChange]);

  // Người dùng tự đổi tab thì bỏ yêu cầu mở tab Nước của deep link (Widget/thông báo), để lần
  // chạm sau với cùng link vẫn được nhận là yêu cầu mới và chuyển đúng tab, kể cả khi màn hình
  // đang mở sẵn (lúc đó sự kiện focus không chạy nên tham số không tự được xóa).
  const openWaterLog = route.params?.openWaterLog;
  const chooseTab = useCallback((nextTab: "add" | "list" | "water" | "focus") => {
    if (openWaterLog) navigation.setParams({ openWaterLog: undefined });
    setTab(nextTab);
  }, [openWaterLog, navigation, setTab]);

  const discardAddForm = useCallback((nextTab: "add" | "waterEntry" | "list" | "waterHistory" | "focus" = "add") => {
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

  const clearWaterDirty = () => {
    waterDirtySources.current = { entry: false, target: false };
    setWaterFormDirty(false);
  };

  const handleWaterFormDirtyChange = (kind: "entry" | "target", dirty: boolean) => {
    waterDirtySources.current[kind] = dirty;
    const hasUnsavedWater = waterDirtySources.current.entry || waterDirtySources.current.target;
    setWaterFormDirty(hasUnsavedWater);
    onAddFormDirtyChange?.(hasUnsavedWater, clearWaterDirty);
  };

  const requestTabChange = (nextTab: "add" | "waterEntry" | "list" | "waterHistory" | "focus") => {
    if (editingFocus) {
      Alert.alert("Bạn đang sửa phiên tập trung", "Rời trang sẽ bỏ nội dung đang sửa. Bạn muốn tiếp tục không?", [
        { text: "Tiếp tục sửa", style: "cancel" },
        { text: "Bỏ thay đổi", style: "destructive", onPress: () => { setEditingFocus(null); setTab(nextTab); } },
      ]);
      return;
    }
    if (waterFormDirty && nextTab !== "waterEntry") {
      Alert.alert("Bạn đang chỉnh sửa nước uống", "Rời form sẽ bỏ thay đổi chưa lưu. Bạn muốn tiếp tục không?", [
        { text: "Tiếp tục chỉnh sửa", style: "cancel" },
        { text: "Bỏ thay đổi", style: "destructive", onPress: () => { clearWaterDirty(); onAddFormDirtyChange?.(false, clearWaterDirty); setTab(nextTab); } },
      ]);
      return;
    }
    if (addFormDirty && nextTab !== "add") {
      Alert.alert("Bạn đang ghi vận động", "Rời form sẽ bỏ nội dung chưa lưu. Bạn muốn tiếp tục không?", [
        { text: "Tiếp tục ghi", style: "cancel" },
        { text: "Bỏ nội dung", style: "destructive", onPress: () => discardAddForm(nextTab) },
      ]);
      return;
    }
    setTab(nextTab);
  };

  const showActivityList = (nextTab: "list" | "waterHistory" | "focus" | "waterEntry" = "list") => {
    Keyboard.dismiss();
    requestTabChange(nextTab);
  };

  const showActivityEntry = () => {
    Keyboard.dismiss();
    requestTabChange("add");
  };

  const openActivityForEdit = (activity: Activity) => {
    Keyboard.dismiss();
    setEditing(activity);
  };

  useEffect(() => {
    const unsubscribe = navigation.addListener("focus", () => {
      if (route.params?.openWaterHistory) {
        setTab("waterHistory");
        navigation.setParams({ openWaterHistory: undefined });
      } else if (route.params?.openWaterLog) {
        setTab("waterEntry");
        navigation.setParams({ openWaterLog: undefined });
      } else {
        setTab("add");
      }
    });
    return unsubscribe;
  }, [navigation, route.params?.openWaterHistory, route.params?.openWaterLog, setTab]);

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
      <ScreenHeading title="Nhật ký sức khỏe" />
      <View style={{ flexDirection: "row", padding: SPACING.xs, backgroundColor: COLORS.surfaceMuted, borderRadius: RADIUS.xl }}>
        {selector("Ghi vận động", tab === "add", showActivityEntry)}
        {selector("Ghi nước", tab === "waterEntry", () => { Keyboard.dismiss(); showActivityList("waterEntry"); })}
        {selector("Xem nhật ký", tab === "list" || tab === "waterHistory" || tab === "focus", () => showActivityList())}
      </View>
      {(tab === "list" || tab === "waterHistory" || tab === "focus") && (
        <View style={{ flexDirection: "row", gap: SPACING.xs, padding: SPACING.xs, backgroundColor: COLORS.surfaceMuted, borderRadius: RADIUS.lg }}>
          {selector("Vận động", tab === "list", () => showActivityList("list"), true)}
          {selector("Nước", tab === "waterHistory", () => showActivityList("waterHistory"), true)}
          {selector("Tập trung", tab === "focus", () => showActivityList("focus"), true)}
        </View>
      )}
    </View>
  );

  return (
    <ScreenContainer scrollable={false} contentContainerStyle={{ flex: 1, minHeight: 0 }}>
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
          ) : tab === "waterEntry" ? <WaterLogScreen header={header} onFormDirtyChange={handleWaterFormDirtyChange}/> : tab === "waterHistory" ? <WaterLogScreen header={header} historyOnly/> : tab === "focus" ? <FocusSessionListScreen header={header} onEdit={setEditingFocus} updatedSession={updatedFocusSession}/> : (
            <ActivityListScreen header={header} onEdit={openActivityForEdit} updatedActivity={updatedActivity}/>
          )}
          {editing && <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: COLORS.background }}>
            <EditActivityScreen
              header={<View style={{ marginBottom: SPACING.md }}><ScreenHeading title="Nhật ký sức khỏe" /><AppText variant="heading" weight="bold" accessibilityRole="header">Sửa vận động</AppText></View>}
              activity={editing}
              onDone={(values) => {
                setUpdatedActivity({
                  ...editing,
                  durationMinutes: values.durationMinutes,
                  occurredAt: values.occurredAt.toISOString(),
                  note: values.note || null,
                  activityType: values.activityType ?? editing.activityType,
                });
                setEditing(null);
                setTab("list");
              }}
              onCancel={() => setEditing(null)}
            />
          </View>}
          {editingFocus && <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: COLORS.background }}>
            <FocusSessionEditor
              key={editingFocus.id}
              header={header}
              session={editingFocus}
              onCancel={() => setEditingFocus(null)}
              onSaved={(updated) => {
                setUpdatedFocusSession({ ...editingFocus, ...updated });
                setEditingFocus(null);
              }}
            />
          </View>}
      </View>
    </ScreenContainer>
  );
}
