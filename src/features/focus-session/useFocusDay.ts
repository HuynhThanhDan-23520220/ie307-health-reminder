import { useCallback, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { readFocusDay } from './focusSessionRepo';

export function useFocusDay(userId: string, offset = 0, revision = 0) {
  const [data, setData] = useState<Awaited<ReturnType<typeof readFocusDay>> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const request = useRef(0);
  const activeRevision = useRef(revision);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const reload = useCallback(function load() {
    const current = ++request.current;
    clearTimeout(timer.current);
    setLoading(true); setData(null); setError('');
    void readFocusDay(userId, offset).then(result => {
      if (current !== request.current) return;
      setData(result);
      if (offset === 0) timer.current = setTimeout(load, Math.max(1, result.end.getTime() - Date.now()));
    }).catch(() => {
      if (current === request.current) setError('Không tải được lịch sử tập trung. Kiểm tra kết nối và database.');
    }).finally(() => { if (current === request.current) setLoading(false); });
  }, [userId, offset]);
  useFocusEffect(useCallback(() => {
    activeRevision.current = revision;
    reload();
    const app = AppState.addEventListener('change', state => { if (state === 'active') reload(); });
    return () => { request.current++; clearTimeout(timer.current); app.remove(); };
  }, [reload, revision]));
  return { data, loading, error, reload };
}
