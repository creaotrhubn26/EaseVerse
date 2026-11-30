import AsyncStorage from '@react-native-async-storage/async-storage';

export const studioEntryKey = '@easeverse/studio-entry';
export function rememberStudioEntry(entry: 'sing' | 'lyrics') {
  void AsyncStorage.setItem(studioEntryKey, entry).catch(() => {});
}
