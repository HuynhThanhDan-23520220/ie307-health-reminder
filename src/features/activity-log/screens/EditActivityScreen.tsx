import type { ReactNode } from 'react';
import { activityRepo, Activity } from "../activityRepo";
import ActivityForm from "../components/ActivityForm";

type Props = { header?: ReactNode; activity: Activity; onDone: () => void; onCancel: () => void };

export default function EditActivityScreen({ header, activity, onDone, onCancel }: Props) {
  return (
    <ActivityForm
      header={header}
      key={activity.id}
      submitLabel="Lưu thay đổi"
      initial={{
        activityType: activity.activityType,
        durationMinutes: activity.durationMinutes,
        occurredAt: new Date(activity.occurredAt),
        note: activity.note ?? "",
      }}
      onSubmit={async (values) => {
        await activityRepo.update(activity.id, values);
        onDone();
      }}
      onCancel={onCancel}
    />
  );
}
