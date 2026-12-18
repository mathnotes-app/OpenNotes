import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { Alert } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { t } from '../i18n';
import { closeNoteTab, getNoteTabsSnapshot, openNoteTab, refreshNoteTabs } from './noteTabsStore';
import { neighbourAfterClose } from './tabsModel';
import type { NoteTabActions } from './NoteTabStrip';

type Flush = React.MutableRefObject<(() => Promise<boolean>) | null>;

/**
 * Tab switching for the editor. A switch saves the visible note first and only
 * then changes the route; the note pane is keyed by id, so the next note mounts
 * with fresh state and can never receive the previous note's pending save.
 */
export function useNoteTabNavigation({ id, primaryFlush, secondId, secondFlush, closeSecond }: {
  id: string | undefined; primaryFlush: Flush; secondId: string | null; secondFlush: Flush; closeSecond: () => void;
}): NoteTabActions {
  const router = useRouter();
  const previous = useRef<string | null>(null);
  const switching = useRef(false);

  useEffect(() => {
    if (!id) return;
    openNoteTab(id, previous.current);
    previous.current = id;
  }, [id]);

  useFocusEffect(useCallback(() => {
    if (id) void refreshNoteTabs(id);
  }, [id]));

  const save = useCallback(async (target: string): Promise<boolean> => {
    const flushes = [primaryFlush.current, target === secondId ? secondFlush.current : null];
    for (const flush of flushes) {
      if (flush && !await flush()) return false;
    }
    return true;
  }, [primaryFlush, secondFlush, secondId]);

  const show = useCallback((target: string) => {
    if (target === secondId) closeSecond();
    router.setParams({ id: target });
  }, [closeSecond, router, secondId]);

  const switchTo = useCallback(async (target: string): Promise<boolean> => {
    if (!id || target === id || switching.current) return false;
    switching.current = true;
    void Haptics.selectionAsync();
    try {
      if (await save(target)) {
        show(target);
        return true;
      }
    } finally {
      switching.current = false;
    }
    return new Promise<boolean>(resolve => {
      Alert.alert(t.editor.saveFailedTitle, t.tabs.saveFailedSwitchBody, [
        { text: t.editor.tryAgain, onPress: () => void switchTo(target).then(resolve) },
        { text: t.tabs.switchAnyway, style: 'destructive', onPress: () => { show(target); resolve(true); } },
        { text: t.editor.stay, style: 'cancel', onPress: () => resolve(false) },
      ]);
    });
  }, [id, save, show]);

  const onClose = useCallback((tabId: string) => {
    if (tabId !== id) {
      closeNoteTab(tabId);
      return;
    }
    const neighbour = neighbourAfterClose(getNoteTabsSnapshot(), tabId);
    if (!neighbour) return;
    void switchTo(neighbour).then(switched => { if (switched) closeNoteTab(tabId); });
  }, [id, switchTo]);

  return useMemo(() => ({ onSelect: (target: string) => { void switchTo(target); }, onClose }), [onClose, switchTo]);
}
