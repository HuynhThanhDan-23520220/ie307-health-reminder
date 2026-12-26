import { View } from 'react-native';
import { AppButton } from './AppButton';
import { SPACING } from '../../theme';

export function HistoryDateNavigation({
  onPrevious,
  onNext,
  onCurrent,
  previousDisabled = false,
  nextDisabled = false,
  currentDisabled = false,
}: {
  onPrevious: () => void;
  onNext: () => void;
  onCurrent: () => void;
  previousDisabled?: boolean;
  nextDisabled?: boolean;
  currentDisabled?: boolean;
}) {
  return <View style={{ flexDirection: 'row', gap: SPACING.sm }}>
    <AppButton title="Trước" variant="outline" disabled={previousDisabled} onPress={onPrevious} style={{ flex: 1, paddingHorizontal: SPACING.xs }}/>
    <AppButton title="Sau" variant="outline" disabled={nextDisabled} onPress={onNext} style={{ flex: 1, paddingHorizontal: SPACING.xs }}/>
    <AppButton title="Hiện tại" variant="outline" disabled={currentDisabled} onPress={onCurrent} style={{ flex: 1, paddingHorizontal: SPACING.xs }}/>
  </View>;
}
