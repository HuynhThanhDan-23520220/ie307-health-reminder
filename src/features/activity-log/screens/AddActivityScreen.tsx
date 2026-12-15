import { useRef } from "react";
import { activityRepo } from "../activityRepo";
import { newRequestId } from "../../../utils/requestId";
import ActivityForm from "../components/ActivityForm";

type Props = {
  prefillMinutes?: number;
  prefillNote?: string;
  prefillKey?: string;
  onDone?: (savedMinutes: number) => void;
};

export default function AddActivityScreen({ prefillMinutes, prefillNote, prefillKey, onDone }: Props) {
  const requestId = useRef(newRequestId());

  return (
    <ActivityForm
      key={`${prefillMinutes ?? "default"}-${prefillNote ?? ""}-${prefillKey ?? ""}`}
      initial={{
        ...(prefillMinutes !== undefined ? { durationMinutes: prefillMinutes } : {}),
        ...(prefillNote !== undefined ? { note: prefillNote } : {}),
      }}
      submitLabel="Lưu vận động"
      onSubmit={async (values) => {
        await activityRepo.create(values, requestId.current);
        requestId.current = newRequestId();
        onDone?.(values.durationMinutes);
      }}
    />
  );
}
