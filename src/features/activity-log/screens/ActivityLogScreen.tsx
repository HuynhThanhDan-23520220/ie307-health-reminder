import { useCallback, useEffect, useState } from "react";
import { Alert, Keyboard, View } from "react-native";
import { AppText, AppButton, ScreenContainer } from "../../../components";
import { COLORS, RADIUS, SPACING } from "../../../theme";
import { MainTabScreenProps } from "../../../app/navigation.types";
import AddActivityScreen from "./AddActivityScreen";
import EditActivityScreen from "./EditActivityScreen";
import ActivityListScreen from "./ActivityListScreen";
import { Activity } from "../activityRepo";

export type ActivityLogScreenProps = MainTabScreenProps<"ActivityLogTab">;

type Props = ActivityLogScreenProps & {
  editingActivity?: Activity | null;
  onEditingActivityChange?: (activity: Activity | null) => void;
  onAddFormDirtyChange?: (dirty: boolean, discard?: () => void) => void;
};

export default function ActivityLogScreen({ navigation, route, editingActivity, onEditingActivityChange, onAddFormDirtyChange }: Props) {
  const [tab, setTab] = useState<"add" | "list">("add");
  const [addFormDirty, setAddFormDirty] = useState(false);
  const [addFormVersion, setAddFormVersion] = useState(0);
  const [internalEditing, setInternalEditing] = useState<Activity | null>(null);
  const controlled = editingActivity !== undefined;
  const editing = controlled ? editingActivity : internalEditing;
  const setEditing = onEditingActivityChange ?? setInternalEditing;
  const prefillMinutes = route.params?.prefillMinutes;

  const discardAddForm = useCallback((nextTab: "add" | "list" = "add") => {
    navigation.setParams({ prefillMinutes: undefined, activityType: undefined, quickEntryId: undefined });
    setAddFormVersion((version) => version + 1);
    setAddFormDirty(false);
    setTab(nextTab);
  }, [navigation]);

  const handleAddFormDirtyChange = useCallback((dirty: boolean) => {
    setAddFormDirty(dirty);
    onAddFormDirtyChange?.(dirty, discardAddForm);
  }, [discardAddForm, onAddFormDirtyChange]);

  const showActivityList = () => {
    if (editing) {
      Keyboard.dismiss();
      setTab("list");
      return;
    }

    if (!addFormDirty) {
      Keyboard.dismiss();
      setTab("list");
      return;
    }

    Alert.alert(
      "Bạn đang ghi vận động",
      "Rời form sẽ bỏ nội dung chưa lưu. Bạn muốn tiếp tục không?",
      [
        { text: "Tiếp tục ghi", style: "cancel" },
        { text: "Bỏ nội dung", style: "destructive", onPress: () => discardAddForm("list") },
      ],
    );
  };

  const showActivityEntry = () => {
    Keyboard.dismiss();
    setTab("add");
  };

  const openActivityForEdit = (activity: Activity) => {
    if (editing) {
      Alert.alert(
        "Bạn đang sửa vận động",
        "Bỏ phần sửa hiện tại để mở bản ghi khác?",
        [
          { text: "Tiếp tục sửa", style: "cancel", onPress: () => setTab("add") },
          {
            text: "Bỏ phần sửa",
            style: "destructive",
            onPress: () => {
              Keyboard.dismiss();
              setEditing(activity);
              setTab("add");
            },
          },
        ],
      );
      return;
    }

    Keyboard.dismiss();
    setEditing(activity);
    setTab("add");
  };

  useEffect(() => {
    if (prefillMinutes !== undefined) setTab("add");
  }, [prefillMinutes, route.params?.activityType, route.params?.quickEntryId]);

  useEffect(() => {
    const unsubscribe = navigation.addListener("focus", () => setTab("add"));
    return unsubscribe;
  }, [navigation]);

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
            onPress={showActivityList}
            style={tabStyle(tab === "list")}
          />
        </View>

        {editing && (
          <View style={{ flex: 1, display: tab === "add" ? "flex" : "none" }}>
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
                setTab("list");
              }}
            />
          </View>
        )}

        {!editing && tab === "add" && (
          <AddActivityScreen
            prefillMinutes={prefillMinutes}
            prefillKey={route.params?.quickEntryId}
            formKey={addFormVersion}
            prefillNote={route.params?.activityType === "stretch" ? "Vươn vai" : route.params?.activityType === "walk" ? "Đi bộ" : undefined}
            onDirtyChange={handleAddFormDirtyChange}
            onDone={() => {
              setAddFormDirty(false);
              onAddFormDirtyChange?.(false, discardAddForm);
              navigation.setParams({ prefillMinutes: undefined, activityType: undefined, quickEntryId: undefined });
              setTab("list");
            }}
          />
        )}

        {tab === "list" && <ActivityListScreen onEdit={openActivityForEdit} />}
      </View>
    </ScreenContainer>
  );
}
