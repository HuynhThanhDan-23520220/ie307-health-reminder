import { useRef, useState } from 'react';
import { View } from 'react-native';
import { ScreenContainer } from '../components';
import { activityRepo } from '../features/activity-log/activityRepo';
import ActivityForm from '../features/activity-log/components/ActivityForm';
import ActivityLogScreen, { ActivityLogScreenProps } from '../features/activity-log/screens/ActivityLogScreen';
import { newRequestId } from '../utils/requestId';

// Keep the normal journal mounted so opening a shortcut preserves an edit in progress.
export function ActivityLogTab({ navigation, route }: ActivityLogScreenProps) {
  const minutes = route.params?.prefillMinutes;
  const type = route.params?.activityType;
  const quick = minutes !== undefined && (type === 'stretch' || type === 'walk');

  return (
    <>
      <View style={{ flex: 1, display: quick ? 'none' : 'flex' }}>
        <ActivityLogScreen
          navigation={navigation}
          route={quick ? { ...route, params: undefined } : route}
        />
      </View>
      {quick && (
        <QuickEntry
          key={`${type}-${minutes}`}
          minutes={minutes}
          note={type === 'stretch' ? 'Vươn vai' : 'Đi bộ'}
          onClose={() => {
            navigation.setParams({ prefillMinutes: undefined, activityType: undefined });
            navigation.navigate('HomeTab');
          }}
        />
      )}
    </>
  );
}

function QuickEntry({ minutes, note, onClose }: {
  minutes: number;
  note: string;
  onClose: () => void;
}) {
  const [requestId] = useState(newRequestId);
  const saving = useRef(false);
  return (
    <ScreenContainer scrollable={false}>
      <ActivityForm
        initial={{ durationMinutes: minutes, note }}
        submitLabel="Lưu vận động"
        onCancel={() => {
          if (!saving.current) onClose();
        }}
        onSubmit={async values => {
          if (saving.current) return;
          saving.current = true;
          try {
            await activityRepo.create(values, requestId);
            onClose();
          } finally {
            saving.current = false;
          }
        }}
      />
    </ScreenContainer>
  );
}
