import type { ReactNode } from 'react';
import { useRef } from "react";
import { activityRepo } from "../activityRepo";
import { newRequestId } from "../../../utils/requestId";
import ActivityForm from "../components/ActivityForm";
import type { ActivityType } from "../activitySchema";

type Props = {
  header?: ReactNode;
  prefillMinutes?: number;
  prefillNote?: string;
  prefillType?: ActivityType;
  prefillKey?: string;
  formKey?: number;
  onDirtyChange?: (dirty: boolean) => void;
  onDone?: (savedMinutes: number) => void;
};

export default function AddActivityScreen({ header, prefillMinutes, prefillNote, prefillType, prefillKey, formKey, onDirtyChange, onDone }: Props) {
  const requestId = useRef(newRequestId());

  return (
    <ActivityForm
      header={header}
      key={`${prefillMinutes ?? "default"}-${prefillNote ?? ""}-${prefillType ?? ""}-${prefillKey ?? ""}-${formKey ?? 0}`}
      initial={{
        ...(prefillMinutes !== undefined ? { durationMinutes: prefillMinutes } : {}),
        ...(prefillNote !== undefined ? { note: prefillNote } : {}),
        activityType: prefillType ?? "other",
      }}
      submitLabel="Lưu vận động"
      onDirtyChange={onDirtyChange}
      markDirtyOnMount={Boolean(prefillKey)}
      onSubmit={async (values) => {
        await activityRepo.create(values, requestId.current);
        requestId.current = newRequestId();
        onDone?.(values.durationMinutes);
      }}
    />
  );
}
