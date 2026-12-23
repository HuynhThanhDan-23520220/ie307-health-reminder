import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import ActivityLogScreen, { ActivityLogScreenProps } from '../features/activity-log/screens/ActivityLogScreen';
import { Activity } from '../features/activity-log/activityRepo';

export const ActivityEditingContext = createContext<(unsaved: boolean, discard?: () => void) => void>(() => {});

export function ActivityLogTab({ navigation, route }: ActivityLogScreenProps) {
  const reportEditing = useContext(ActivityEditingContext);
  const [editing, setEditing] = useState<Activity | null>(null);
  const [unsavedAdd, setUnsavedAdd] = useState(false);
  const discardAddRef = useRef<() => void>(() => {});

  const discardUnsaved = useCallback(() => {
    setEditing(null);
    setUnsavedAdd(false);
    discardAddRef.current();
  }, []);

  const reportUnsaved = useCallback((dirty: boolean, discard?: () => void) => {
    setUnsavedAdd(dirty);
    if (discard) discardAddRef.current = discard;
    reportEditing(editing !== null || dirty, discardUnsaved);
  }, [discardUnsaved, editing, reportEditing]);

  useEffect(() => {
    reportEditing(editing !== null || unsavedAdd, discardUnsaved);
  }, [discardUnsaved, editing, reportEditing, unsavedAdd]);

  return (
    <ActivityLogScreen
      navigation={navigation}
      route={route}
      editingActivity={editing}
      onEditingActivityChange={setEditing}
      onAddFormDirtyChange={reportUnsaved}
    />
  );
}
