// import { useEffect, useRef, useState } from 'react';
// import { View } from 'react-native';
// import { AppButton, AppInput, AppText } from '../../components';
// import { COLORS, SPACING } from '../../theme';
// import { ReminderTimePicker } from '../reminders/components/ReminderTimePicker';
// import { validateSchedule, type ReminderOptions } from '../reminders/reminder-schema';
// import { createReminder, listReminders, updateReminder, type ReminderSchedule } from '../reminders/services/reminder-api';
// import { applySchedule } from '../reminders/services/reminder-scheduler';
// import { ensureNotificationSetup } from '../reminders/services/notification-setup';

// const EVERY_DAY = [1, 2, 3, 4, 5, 6, 7];
// const WATER_OPTIONS: ReminderOptions = {
//   reminder_type: 'water', schedule_type: 'interval', end_time: '22:00:00', interval_minutes: 60,
//   quiet_start_time: null, quiet_end_time: null,
// };

// const timeInput = (value?: string | null, fallback = '') => value?.slice(0, 5) ?? fallback;

// export function WaterReminderSettings() {
//   const [schedule, setSchedule] = useState<ReminderSchedule | null>(null);
//   const [start, setStart] = useState('07:00');
//   const [end, setEnd] = useState('22:00');
//   const [interval, setInterval] = useState('60');
//   const [loading, setLoading] = useState(true);
//   const [saving, setSaving] = useState(false);
//   const [message, setMessage] = useState('');
//   const busy = useRef(false);

//   useEffect(() => {
//     let active = true;
//     void listReminders().then(items => {
//       if (!active) return;
//       const existing = items.find(item => item.reminder_type === 'water') ?? null;
//       setSchedule(existing);
//       if (existing) {
//         setStart(timeInput(existing.local_time, '07:00'));
//         setEnd(timeInput(existing.end_time, '22:00'));
//         setInterval(String(existing.interval_minutes ?? 60));
//       }
//     }).catch(() => { if (active) setMessage('Không tải được cài đặt nhắc uống nước.'); })
//       .finally(() => { if (active) setLoading(false); });
//     return () => { active = false; };
//   }, []);

//   async function save(enabled: boolean) {
//     if (busy.current) return;
//     const options: ReminderOptions = {
//       ...WATER_OPTIONS, end_time: `${end}:00`, interval_minutes: Number(interval),
//     };
//     const validation = validateSchedule(`${start}:00`, EVERY_DAY, options);
//     if (validation) { setMessage(validation); return; }
//     busy.current = true; setSaving(true); setMessage('');
//     try {
//       const permission = await ensureNotificationSetup();
//       if (enabled && !permission.granted) throw new Error('Hãy cho phép ứng dụng gửi thông báo trong cài đặt điện thoại.');
//       const input = { local_time: `${start}:00`, days_of_week: EVERY_DAY, enabled, ...options };
//       const saved = schedule ? await updateReminder(schedule.id, input) : await createReminder(input);
//       setSchedule(saved);
//       await applySchedule(saved);
//       setMessage(enabled ? 'Đã lưu lịch nhắc uống nước.' : 'Đã tắt lịch nhắc uống nước.');
//     } catch (error) {
//       setMessage(error instanceof Error ? error.message : 'Không lưu được lịch nhắc. Hãy thử lại.');
//     } finally { busy.current = false; setSaving(false); }
//   }

//   return <View style={{ gap: SPACING.sm }}>
//     <AppText variant="subtitle" weight="bold">Nhắc uống nước</AppText>
//     <AppText variant="bodySmall" color={COLORS.textSecondary}>Chọn khung giờ thức và khoảng cách giữa các lần nhắc.</AppText>
//     <AppText weight="600">Bắt đầu</AppText>
//     <ReminderTimePicker value={start} onChange={setStart} disabled={loading || saving} accessibilityLabel="Giờ bắt đầu nhắc uống nước" />
//     <AppText weight="600">Kết thúc</AppText>
//     <ReminderTimePicker value={end} onChange={setEnd} disabled={loading || saving} accessibilityLabel="Giờ kết thúc nhắc uống nước" />
//     <AppText weight="600">Nhắc lại sau (phút)</AppText>
//     <AppInput value={interval} onChangeText={setInterval} keyboardType="number-pad" placeholder="Ví dụ: 20"
//       accessibilityLabel="Khoảng cách nhắc uống nước, phút" editable={!loading && !saving} />
//     <View style={{ flexDirection: 'row', gap: SPACING.sm }}>
//       <AppButton title="Lưu & bật nhắc" loading={saving} disabled={loading} onPress={() => void save(true)} style={{ flex: 1 }} />
//       {schedule?.enabled && <AppButton title="Tắt" variant="outline" disabled={loading || saving} onPress={() => void save(false)} style={{ flex: 1 }} />}
//     </View>
//     {!!message && <AppText variant="bodySmall" color={message.startsWith('Đã ') ? COLORS.primary : COLORS.danger}>{message}</AppText>}
//   </View>;
// }
