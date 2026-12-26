import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import ActivityLogScreen, { ActivityLogScreenProps } from '../features/activity-log/screens/ActivityLogScreen';
import { Activity } from '../features/activity-log/activityRepo';

export const ActivityEditingContext = createContext<(unsaved: boolean, discard?: () => void) => void>(() => {});

export function ActivityLogTab({ navigation, route }: ActivityLogScreenProps) {
  const reportEditing = useContext(ActivityEditingContext);
  const [editing, setEditing] = useState<Activity | null>(null);
  const [unsavedAdd, setUnsavedAdd] = useState(false);
  const [editingFocus, setEditingFocus] = useState(false);
  const discardAddRef = useRef<() => void>(() => {});
  const discardFocusRef = useRef<() => void>(() => {});

  const discardUnsaved = useCallback(() => {
    setEditing(null);
    setUnsavedAdd(false);
    discardAddRef.current();
    discardFocusRef.current();
  }, []);

  const reportUnsaved = useCallback((dirty: boolean, discard?: () => void) => {
    setUnsavedAdd(dirty);
    if (discard) discardAddRef.current = discard;
    reportEditing(editing !== null || dirty || editingFocus, discardUnsaved);
  }, [discardUnsaved, editing, editingFocus, reportEditing]);

  const reportFocusEditing = useCallback((active: boolean, discard?: () => void) => {
    setEditingFocus(active);
    if (discard) discardFocusRef.current = discard;
    reportEditing(editing !== null || unsavedAdd || active, discardUnsaved);
  }, [discardUnsaved, editing, reportEditing, unsavedAdd]);

  useEffect(() => {
    reportEditing(editing !== null || unsavedAdd || editingFocus, discardUnsaved);
  }, [discardUnsaved, editing, editingFocus, reportEditing, unsavedAdd]);

  return (
    <ActivityLogScreen
      navigation={navigation}
      route={route}
      editingActivity={editing}
      onEditingActivityChange={setEditing}
      onAddFormDirtyChange={reportUnsaved}
      onFocusEditChange={reportFocusEditing}
    />
  );
}
