import { useRef, useState } from 'react';
import { View } from 'react-native';
import { AppButton, AppInput, AppText } from '../../components';
import { COLORS, SPACING } from '../../theme';
import { newRequestId } from '../../utils/requestId';
import { waterRepo, type WaterLog } from './waterRepo';
import { parseWaterDate, toWaterDateFields, waterSchema, WATER_PRESETS, type WaterInput } from './waterSchema';

export function WaterForm({ item, compact = false, onSaved, onCancel }: { item?: WaterLog; compact?: boolean; onSaved: () => void; onCancel?: () => void }) {
  const [amount, setAmount] = useState(item ? String(item.amount_ml) : '');
  const [fields, setFields] = useState(() => toWaterDateFields(item ? new Date(item.occurred_at) : new Date()));
  const [saving, setSaving] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const busy = useRef(false);
  const attempt = useRef<{ input: WaterInput; requestId: string } | null>(null);

  async function save(value?: number) {
    if (busy.current) return;
    let current = attempt.current;
    if (!current) {
      const raw = value === undefined ? Number(amount.trim()) : value;
      const date = compact ? new Date() : parseWaterDate(fields.date, fields.time);
      // Khi chỉ sửa lượng nước, không làm mất giây/mili giây của thời điểm cũ.
      const original = item ? toWaterDateFields(new Date(item.occurred_at)) : null;
      const occurredAt = original?.date === fields.date && original?.time === fields.time ? new Date(item!.occurred_at) : date;
      if (!occurredAt) { setError('Ngày giờ không hợp lệ. Nhập YYYY-MM-DD và HH:mm.'); return; }
      if (!waterSchema.safeParse({ amountMl: raw, occurredAt }).success) { setError('Nhập lượng nước nguyên dương hợp lệ và thời điểm không ở tương lai.'); return; }
      current = { input: { amountMl: raw, occurredAt }, requestId: newRequestId() };
      attempt.current = current;
    }
    busy.current = true; setSaving(true); setError(''); setMessage('');
    try {
      if (item) await waterRepo.update(item.id, current.input);
      else await waterRepo.create(current.input, current.requestId);
      attempt.current = null; setPending(false); setAmount('');
      setFields(toWaterDateFields(new Date()));
      setMessage(`Đã lưu ${current.input.amountMl} ml.`); onSaved();
    } catch {
      setPending(true); setError('Chưa xác nhận được việc lưu nước uống. Thử lại với cùng yêu cầu hoặc kiểm tra nhật ký.');
    } finally { busy.current = false; setSaving(false); }
  }

  const locked = saving || pending;
  return <View style={{ gap: SPACING.sm }}>
    {!item && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs }}>
      {WATER_PRESETS.map(ml => <AppButton key={ml} title={`+${ml} ml`} variant="outline" disabled={locked} onPress={() => compact ? void save(ml) : setAmount(String(ml))} style={{ flexGrow: 1 }} />)}
    </View>}
    <AppText weight="600">Lượng nước (ml)</AppText>
    <AppInput accessibilityLabel="Lượng nước (ml)" value={amount} onChangeText={setAmount} keyboardType="number-pad" placeholder="Nhập số ml" editable={!locked} />
    {!compact && <>
      <AppText weight="600">Ngày và giờ uống (giờ thiết bị)</AppText>
      <AppInput accessibilityLabel="Ngày uống" value={fields.date} onChangeText={date => setFields(old => ({ ...old, date }))} placeholder="YYYY-MM-DD" editable={!locked} />
      <AppInput accessibilityLabel="Giờ uống" value={fields.time} onChangeText={time => setFields(old => ({ ...old, time }))} placeholder="HH:mm" editable={!locked} />
    </>}
    <AppButton title={pending ? 'Thử lưu nước lại' : item ? 'Lưu sửa nước uống' : 'Lưu nước uống'} loading={saving} onPress={() => void save()} />
    {pending && <AppButton title="Bỏ yêu cầu và kiểm tra nhật ký" variant="outline" disabled={saving} onPress={() => { attempt.current = null; setPending(false); setError('Hãy kiểm tra nhật ký trước khi ghi lại để tránh trùng.'); onSaved(); }} />}
    {onCancel && <AppButton title="Hủy ghi nước" variant="outline" disabled={saving} onPress={onCancel} />}
    {!!error && <AppText color={COLORS.danger} accessibilityLiveRegion="polite">{error}</AppText>}
    {!!message && <AppText color={COLORS.primary} accessibilityLiveRegion="polite">{message}</AppText>}
  </View>;
}
