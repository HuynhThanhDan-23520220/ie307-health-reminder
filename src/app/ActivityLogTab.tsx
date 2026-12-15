import { createContext, useContext, useEffect, useState } from 'react';
import ActivityLogScreen, { ActivityLogScreenProps } from '../features/activity-log/screens/ActivityLogScreen';
import { Activity } from '../features/activity-log/activityRepo';

export const ActivityEditingContext = createContext<(editing: boolean, discard?: () => void) => void>(() => {});

export function ActivityLogTab({ navigation, route }: ActivityLogScreenProps) {
  const reportEditing = useContext(ActivityEditingContext);
  const [editing, setEditing] = useState<Activity | null>(null);

  useEffect(() => {
    reportEditing(editing !== null, () => setEditing(null));
  }, [editing, reportEditing]);

  return (
    <ActivityLogScreen
      navigation={navigation}
      route={route}
      editingActivity={editing}
      onEditingActivityChange={setEditing}
    />
  );
}
