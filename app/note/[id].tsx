import { inkDisplayColor } from '@mathnotes/mobile-ink';
import {selectedOverlayTouchRects} from '../../src/utils/overlayTouchRects';
import {useOverlayHistory} from '../../src/components/editor/history/useOverlayHistory';
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  Keyboard,
  Linking,
  KeyboardAvoidingView,
  Platform,
  PixelRatio,
  processColor,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import {
  ContinuousDocumentCanvas as InfiniteInkCanvas,
  type ContinuousDocumentCanvasRef,
  type InkTextBox,
  type InsertedElement,
  type NotebookPage,
  type SerializedNotebookData,
} from '@mathnotes/mobile-ink';
import {
  EditorHeader,
  EDITOR_HEADER_BAR_HEIGHT,
} from '../../src/components/editor/EditorHeader';
import {
  FloatingToolbar,
  type ToolbarButtonAnchor,
} from '../../src/components/editor/FloatingToolbar';
import { PageSidebar } from '../../src/components/editor/PageSidebar';
import { PullToAddPageIndicator, type PullToAddPageIndicatorRef } from '../../src/components/editor/PullToAddPageIndicator';
import { RecordingsBar } from '../../src/components/editor/RecordingsBar';
import { useVoiceNotes } from '../../src/hooks/useVoiceNotes';
import { pagePointForContentTap } from '../../src/utils/voiceNotes';
import { SplitNotePicker } from '../../src/components/editor/SplitNotePicker';
import { ToolSettingsPopover } from '../../src/components/editor/ToolSettingsPopover';
import { PreferencesSheet } from '../../src/components/ui/PreferencesSheet';
import { ItemActionsMenu } from '../../src/components/library/ItemActionsMenu';
import { RenameDialog } from '../../src/components/library/RenameDialog';
import { OverlayLayer, type OverlaySelection } from '../../src/components/editor/OverlayLayer';
import { usePaperAppearance, useTheme } from '../../src/hooks/useTheme';
import { usePreferences } from '../../src/hooks/Preferences';
import { useToolState } from '../../src/hooks/useToolState';
import { useAutosave, type AutosaveStatus } from '../../src/hooks/useAutosave';
import { useViewportTransformStore } from '../../src/hooks/useViewportTransform';
import {
  cancelThumbnailRepairs,
  getNote,
  readSavedNote,
  renameNote,
  saveNoteBody,
  setNoteLineSpacing,
} from '../../src/services/notesRepo';
import { createEmptyNotebookData } from '../../src/services/noteBodyStorage';
import {
  pickFromCamera,
  pickFromLibrary,
  type PickedImageResult,
} from '../../src/services/imageInsertStorage';
import { pageSelection } from '../../src/utils/pageSelection';
import { removeNotebookPage } from '../../src/utils/pageRemoval';
import { exportNotebookAsPdf } from '../../src/services/exportService';
import { resolvePdfRenderUri } from '../../src/services/pdfUtilsModule';
import { recordSuccessfulNoteSave } from '../../src/services/lifecycleService';
import { duplicateAssetPosition } from '../../src/utils/continuousAssets';
import { documentVisualLayers, imageAtContentPoint } from '../../src/utils/visualLayerOrder';
import { insertImagePosition } from '../../src/utils/insertImagePosition';
import { paperBackgroundType, resolveLineSpacing } from '../../src/utils/paperSpacing';
import { textBoxId, insertedElementId } from '../../src/utils/id';
import { spacing } from '../../src/theme/spacing';
import { t } from '../../src/i18n';
import { typography } from '../../src/theme/typography';
import type { LineSpacing, NoteMetadata } from '../../src/types/note';
import type { ToolDescriptor } from '../../src/utils/toolPalette';

const CONTENT_PADDING = 16;
const PAGE_WIDTH = 820;
const PAGE_HEIGHT = 1061;
const FINGER_DRAWING_PREF_KEY = 'opennotes.editor.fingerDrawingEnabled';

type EditorAction =
  | { kind: 'insertImage' }
  | { kind: 'exportPages' }
  | { kind: 'preferences' }
  | { kind: 'rename' };

interface PageOverlayState {
  textBoxes: InkTextBox[];
  insertedElements: InsertedElement[];
}

interface PagePreviewSnapshot {
  previewUri: string;
  previewDataSignature?: string;
}

function emptyOverlay(): PageOverlayState {
  return { textBoxes: [], insertedElements: [] };
}

function overlayFromPage(page: NotebookPage): PageOverlayState {
  return {
    textBoxes: page.textBoxes ? page.textBoxes.map((b) => ({ ...b })) : [],
    insertedElements: page.insertedElements
      ? page.insertedElements.map((el) => ({ ...el }))
      : [],
  };
}

function previewFromPage(page: NotebookPage): PagePreviewSnapshot | null {
  if (!page.previewUri) return null;
  return {
    previewUri: page.previewUri,
    previewDataSignature: page.previewDataSignature,
  };
}

function mergePreviewIntoPage(
  page: NotebookPage,
  preview?: PagePreviewSnapshot | null,
): NotebookPage {
  if (page.previewUri || !preview?.previewUri) return page;
  const signaturesConflict =
    Boolean(page.dataSignature) &&
    Boolean(preview.previewDataSignature) &&
    page.dataSignature !== preview.previewDataSignature;
  if (signaturesConflict) return page;
  return {
    ...page,
    previewUri: preview.previewUri,
    previewDataSignature: preview.previewDataSignature,
  };
}

function defaultFingerDrawingForViewport(width: number, height: number): boolean {
  return Math.min(width, height) < 768;
}

export default function NoteScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { width } = useWindowDimensions();
  const [workspaceWidth, setWorkspaceWidth] = useState(width);
  const [secondId, setSecondId] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const secondFlush = useRef<(() => Promise<boolean>) | null>(null);
  const closePicker = useCallback(() => setPicking(false), []);
  const closeSecond = useCallback(() => { secondFlush.current = null; setSecondId(null); }, []);
  const beforeLeave = useCallback(async () => {
    if (!secondId || !secondFlush.current) return true;
    if (await secondFlush.current()) return true;
    Alert.alert(t.editor.saveFailedTitle, t.editor.saveFailedBody);
    return false;
  }, [secondId]);
  const paneWidth = secondId ? (workspaceWidth - StyleSheet.hairlineWidth) / 2 : workspaceWidth;
  if (!id) return null;
  return <View style={{flex: 1, flexDirection: 'row'}} onLayout={event => setWorkspaceWidth(event.nativeEvent.layout.width)}>
    <View style={{flex: 1, overflow: 'hidden'}}>
      <NotePane id={id} paneWidth={paneWidth} isSplit={Boolean(secondId)} onSplit={!secondId && workspaceWidth >= 720 ? () => setPicking(true) : undefined}
        beforeLeave={beforeLeave} />
    </View>
    {secondId && <>
      <View style={{width: StyleSheet.hairlineWidth, backgroundColor: '#888'}} />
      <View style={{flex: 1, overflow: 'hidden'}}>
        <NotePane key={secondId} id={secondId} paneWidth={paneWidth} isSplit screenOffsetX={paneWidth + StyleSheet.hairlineWidth}
          onClosed={closeSecond} flushRef={secondFlush} />
      </View>
    </>}
    <SplitNotePicker visible={picking} excludeId={id} onClose={closePicker}
      onChoose={selected => { setPicking(false); setSecondId(selected); }} />
  </View>;
}

function NotePane({ id, paneWidth, isSplit = false, screenOffsetX = 0, onSplit, onClosed, beforeLeave, flushRef }: {
  id: string; paneWidth: number; isSplit?: boolean; screenOffsetX?: number; onSplit?: () => void;
  onClosed?: () => void; beforeLeave?: () => Promise<boolean>;
  flushRef?: React.MutableRefObject<(() => Promise<boolean>) | null>;
}) {
  const theme = useTheme();
  const paperAppearance = usePaperAppearance();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: viewportHeight } = useWindowDimensions();
  const viewportWidth = paneWidth;

  const canvasRef = useRef<ContinuousDocumentCanvasRef | null>(null);
  const pendingBodyRef = useRef<SerializedNotebookData | null>(null);
  const canvasReadyRef = useRef(false);
  const isMountedRef = useRef(true);
  // Exit flow state: 'editing' (normal), 'confirming' (final save running or
  // its failure dialog showing), 'navigating' (leaving; UI updates frozen).
  const exitRef = useRef<'editing' | 'confirming' | 'navigating'>('editing');
  const fingerDrawingPrefLoadedRef = useRef(false);
  const storedPreviewByPageIdRef = useRef(new Map<string, PagePreviewSnapshot>());
  const lastPenToolRef = useRef<'pen' | 'highlighter' | 'crayon' | 'calligraphy'>('pen');

  const [metadata, setMetadata] = useState<NoteMetadata | null>(null);
  const [lineSpacingBusy, setLineSpacingBusy] = useState(false);
  const lineSpacingBusyRef = useRef(false);
  const [pdfRenderUri, setPdfRenderUri] = useState<string>();
  const [enginePages, setEnginePages] = useState<NotebookPage[]>([]);
  const enginePagesRef = useRef(enginePages);
  const updateEnginePages = useCallback((pages: NotebookPage[]) => {
    enginePagesRef.current = pages;
    setEnginePages(pages);
  }, []);
  const flushHistoryRef = useRef<() => Promise<void>>(async () => {});
  const [overlayMap, setOverlayMap] = useState<Map<string, PageOverlayState>>(
    () => new Map(),
  );
  const overlayMapRef = useRef(overlayMap);
  const replaceOverlayMap = useCallback((next: Map<string, PageOverlayState>) => {
    overlayMapRef.current = next;
    setOverlayMap(next);
  }, []);

  const [currentPageIndex, setCurrentPageIndex] = useState(0);
  const [autosaveStatus, setAutosaveStatus] = useState<AutosaveStatus>('idle');
  const [loading, setLoading] = useState(true);
  const [bodyLoadFailed, setBodyLoadFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  // Autosave stays disabled until the body has loaded (or the user explicitly
  // chose to start blank), so nothing can overwrite an unread body on disk.
  const [bodyReady, setBodyReady] = useState(false);
  const [nativeContentReady, setNativeContentReady] = useState(false);
  const [selection, setSelection] = useState<OverlaySelection | null>(null);
  const [action, setAction] = useState<EditorAction | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [isPageSidebarOpen, setIsPageSidebarOpen] = useState(false);
  const defaultFingerDrawingEnabled = useMemo(
    () => defaultFingerDrawingForViewport(windowWidth, viewportHeight),
    [viewportHeight, windowWidth],
  );
  const [fingerDrawingEnabled, setFingerDrawingEnabled] = useState(
    defaultFingerDrawingEnabled,
  );
  const [toolPopover, setToolPopover] = useState<{
    descriptor: ToolDescriptor;
    anchor: ToolbarButtonAnchor;
  } | null>(null);

  const { toolState, setToolState, selectTool, selectToolIfActive, toolColors } = useToolState();
  const { returnToPen, holdToShape, autoAddPages } = usePreferences();
  const pullIndicatorRef = useRef<PullToAddPageIndicatorRef | null>(null);
  const pullArmedRef = useRef(false);
  const { store } = useViewportTransformStore();

  const safeStatusChange = useCallback((next: AutosaveStatus) => {
    if (isMountedRef.current) setAutosaveStatus(next);
  }, []);

  const rememberPagePreviews = useCallback((pages: NotebookPage[]) => {
    const next = new Map(storedPreviewByPageIdRef.current);
    for (const page of pages) {
      const preview = previewFromPage(page);
      if (preview) next.set(page.id, preview);
    }
    storedPreviewByPageIdRef.current = next;
  }, []);

  const mergeStoredPreviews = useCallback((pages: NotebookPage[]) => {
    const previews = storedPreviewByPageIdRef.current;
    return pages.map((page) => mergePreviewIntoPage(page, previews.get(page.id)));
  }, []);

  /** The canvas ink with this editor's text boxes and images folded in. */
  // Pass flushHistory: false only from inside the overlay history queue,
  // which already ran every earlier transaction (flushing there would wait
  // on itself).
  const readMergedNotebook = useCallback(async (
    canvas: ContinuousDocumentCanvasRef,
    { flushHistory = true }: { flushHistory?: boolean } = {},
  ): Promise<SerializedNotebookData> => {
    if (flushHistory) await flushHistoryRef.current();
    const canvasData = await canvas.getNotebookData();
    const overlay = overlayMapRef.current;
    const mergedPages = mergeStoredPreviews(canvasData.pages).map((page) => {
      const overlayForPage = overlay.get(page.id);
      if (!overlayForPage) return page;
      return {
        ...page,
        textBoxes: overlayForPage.textBoxes,
        insertedElements: overlayForPage.insertedElements,
      };
    });
    rememberPagePreviews(mergedPages);
    return { ...canvasData, pages: mergedPages };
  }, [mergeStoredPreviews, rememberPagePreviews]);

  const persistMerged = useCallback(async () => {
    if (!id || !canvasRef.current) return;
    const merged = await readMergedNotebook(canvasRef.current);
    const result = await saveNoteBody(id, merged);
    if (!result.ok) {
      throw new Error('Note body storage did not complete successfully.');
    }
    await recordSuccessfulNoteSave(id);
  }, [id, readMergedNotebook]);

  const [autosaveEnabled, setAutosaveEnabled] = useState(true);
  const {
    schedule: scheduleAutosave,
    flushNow,
    cancelPending: cancelPendingAutosave,
  } = useAutosave({
    onSave: persistMerged,
    onStatusChange: safeStatusChange,
    enabled: Boolean(id) && autosaveEnabled && bodyReady,
  });
  const voice = useVoiceNotes(id, metadata, setMetadata);
  const stopVoiceRecording = voice.stopRecording;
  // Leaving the note (or a split pane closing) keeps whatever was recorded.
  const flushWithRecording = useCallback(async () => {
    await stopVoiceRecording();
    return flushNow();
  }, [flushNow, stopVoiceRecording]);
  if (flushRef) flushRef.current = flushWithRecording;
  const stopRecordingRef = useRef(stopVoiceRecording);
  stopRecordingRef.current = stopVoiceRecording;
  useEffect(() => () => { void stopRecordingRef.current(); }, []);

  const history = useOverlayHistory({fileId: id, canvasRef,
    readPages: () => enginePagesRef.current.map(page => ({...page, ...overlayMapRef.current.get(page.id)})),
    writePages: pages => replaceOverlayMap(new Map(pages.map(page => [page.id, overlayFromPage(page)]))),
    onChange: scheduleAutosave,
  });
  flushHistoryRef.current = history.flushOverlayHistory;

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    AsyncStorage.getItem(FINGER_DRAWING_PREF_KEY)
      .then((raw) => {
        if (cancelled || !isMountedRef.current) return;
        if (raw === 'true' || raw === 'false') {
          setFingerDrawingEnabled(raw === 'true');
        } else {
          setFingerDrawingEnabled(defaultFingerDrawingEnabled);
        }
      })
      .catch((error) => {
        if (__DEV__) console.warn('[NoteScreen] finger drawing pref load failed', error);
      })
      .finally(() => {
        if (!cancelled) fingerDrawingPrefLoadedRef.current = true;
      });
    return () => {
      cancelled = true;
    };
  }, [defaultFingerDrawingEnabled]);

  useEffect(() => {
    if (!fingerDrawingPrefLoadedRef.current) return;
    AsyncStorage.setItem(
      FINGER_DRAWING_PREF_KEY,
      fingerDrawingEnabled ? 'true' : 'false',
    ).catch((error) => {
      if (__DEV__) console.warn('[NoteScreen] finger drawing pref save failed', error);
    });
  }, [fingerDrawingEnabled]);

  const handleCanvasLoadError = useCallback((error: unknown) => {
    if (__DEV__) console.warn('[NoteScreen] native notebook load failed', error);
    if (!isMountedRef.current) return;
    canvasReadyRef.current = false;
    setNativeContentReady(false);
    pendingBodyRef.current = null;
    setBodyReady(false);
    setBodyLoadFailed(true);
  }, []);

  const applyNotebookData = useCallback(
    (notebookData: SerializedNotebookData): Promise<void> => {
      setNativeContentReady(false);
      rememberPagePreviews(notebookData.pages);
      updateEnginePages(mergeStoredPreviews(notebookData.pages));
      const initialMap = new Map<string, PageOverlayState>();
      for (const page of notebookData.pages) {
        initialMap.set(page.id, overlayFromPage(page));
      }
      replaceOverlayMap(initialMap);
      setBodyReady(true);
      if (canvasReadyRef.current && canvasRef.current) {
        return canvasRef.current.loadNotebookData(notebookData).then(() => {
          if (isMountedRef.current) setNativeContentReady(true);
        }).catch(handleCanvasLoadError);
      }
      pendingBodyRef.current = notebookData;
      return Promise.resolve();
    },
    [mergeStoredPreviews, rememberPagePreviews, handleCanvasLoadError],
  );

  // Initial load
  useEffect(() => {
    let cancelled = false;
    if (!id) return;
    storedPreviewByPageIdRef.current = new Map();
    setBodyReady(false);
    setBodyLoadFailed(false);
    updateEnginePages([]);
    setCurrentPageIndex(0);
    setLoading(true);
    (async () => {
      try {
        const [meta, body] = await readSavedNote(id);
        if (cancelled) return;
        const sourceUri = meta?.pdfUri ?? undefined;
        const renderUri = await resolvePdfRenderUri(sourceUri).catch(() => sourceUri);
        if (cancelled) return;
        setPdfRenderUri(renderUri);
        setMetadata(meta);
        if (body.kind === 'unreadable') {
          // A body file exists but cannot be read. Never fall back to an empty
          // notebook here: autosave would overwrite the file and destroy
          // whatever it still contains.
          setBodyLoadFailed(true);
          return;
        }
        void applyNotebookData(body.kind === 'ok' ? body.data : createEmptyNotebookData());
      } catch (error) {
        if (__DEV__) console.warn('[NoteScreen] load failed', error);
        if (!cancelled) setBodyLoadFailed(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, applyNotebookData, loadAttempt]);

  const retryLoad = useCallback(() => {
    setLoadAttempt((value) => value + 1);
  }, []);

  const startBlankAfterLoadFailure = useCallback(() => {
    Alert.alert(
      t.editor.startBlankTitle,
      t.editor.startBlankBody,
      [
        { text: t.common.cancel, style: 'cancel' },
        {
          text: t.editor.startBlankConfirm,
          style: 'destructive',
          onPress: () => {
            setBodyLoadFailed(false);
            void applyNotebookData(createEmptyNotebookData());
          },
        },
      ],
    );
  }, [applyNotebookData]);

  const handleCanvasReady = useCallback(() => {
    canvasReadyRef.current = true;
    const pending = pendingBodyRef.current;
    if (pending) {
      pendingBodyRef.current = null;
      void canvasRef.current?.loadNotebookData(pending).then(() => {
        if (isMountedRef.current) setNativeContentReady(true);
      }).catch(handleCanvasLoadError);
    } else {
      setNativeContentReady(true);
    }
  }, [handleCanvasLoadError]);

  const handlePagesChange = useCallback((next: NotebookPage[]) => {
    if (!isMountedRef.current || exitRef.current === 'navigating') return;
    rememberPagePreviews(next);
    const pagesWithPreviews = mergeStoredPreviews(next);
    updateEnginePages(pagesWithPreviews);
    // Make sure every page id has an overlay slot; drop overlays for removed pages.
    {
      const prev = overlayMapRef.current;
      let changed = false;
      const nextMap = new Map(prev);
      const idsInPages = new Set(pagesWithPreviews.map((p) => p.id));
      for (const page of pagesWithPreviews) {
        if (!nextMap.has(page.id)) {
          nextMap.set(page.id, overlayFromPage(page));
          changed = true;
        }
      }
      for (const key of Array.from(nextMap.keys())) {
        if (!idsInPages.has(key)) {
          nextMap.delete(key);
          changed = true;
        }
      }
      if (changed) replaceOverlayMap(nextMap);
    }
  }, [mergeStoredPreviews, rememberPagePreviews]);

  const handleDrawingChange = useCallback(() => {
    if (exitRef.current === 'navigating') return;
    scheduleAutosave();
  }, [scheduleAutosave]);

  const handleTransform = useCallback(
    (t: Parameters<typeof store.onTransformChange>[0]) => {
      if (exitRef.current === 'navigating') return;
      store.onTransformChange(t);
    },
    [store],
  );

  const handleCurrentPageChange = useCallback((nextPageIndex: number) => {
    if (!isMountedRef.current || exitRef.current === 'navigating') return;
    setCurrentPageIndex(nextPageIndex);
  }, []);

  // Push tool state to canvas whenever it changes
  useEffect(() => {
    canvasRef.current?.setTool(toolState);
    if (toolState.toolType === 'pen' || toolState.toolType === 'highlighter' ||
        toolState.toolType === 'crayon' || toolState.toolType === 'calligraphy') {
      lastPenToolRef.current = toolState.toolType;
    }
  }, [toolState]);

  const handleToolPress = useCallback(
    (tool: ToolDescriptor, alreadyActive: boolean, anchor: ToolbarButtonAnchor) => {
      if (
        tool.type === 'pen' ||
        tool.type === 'highlighter' ||
        tool.type === 'crayon' ||
        tool.type === 'calligraphy'
      ) {
        lastPenToolRef.current = tool.type;
      }
      if (alreadyActive) {
        if (tool.supportsColor || tool.supportsWidth) {
          setToolPopover({ descriptor: tool, anchor });
        } else if (tool.type === 'insert') {
          setAction({ kind: 'insertImage' });
        }
        return;
      }
      selectTool(tool.type);
      setSelection(null);
      setToolPopover(null);
      if (tool.type === 'insert') {
        setAction({ kind: 'insertImage' });
      }
    },
    [selectTool],
  );

  const handleToolLongPress = useCallback(
    (tool: ToolDescriptor, anchor: ToolbarButtonAnchor) => {
      if (!tool.supportsColor && !tool.supportsWidth) return;
      selectTool(tool.type);
      setSelection(null);
      setToolPopover({ descriptor: tool, anchor });
    },
    [selectTool],
  );

  const handleChangeToolSettings = useCallback(
    (patch: { width?: number; color?: string; eraserMode?: string }) => {
      setToolState((prev) => ({
        ...prev,
        width: patch.width ?? prev.width,
        color: patch.color ?? prev.color,
        eraserMode: patch.eraserMode ?? prev.eraserMode,
      }));
    },
    [setToolState],
  );

  const handleUndo = useCallback(() => {
    history.undoHistory();
    scheduleAutosave();
  }, [scheduleAutosave, history.undoHistory]);
  const handleRedo = useCallback(() => {
    history.redoHistory();
    scheduleAutosave();
  }, [scheduleAutosave, history.redoHistory]);

  const handleJumpToPage = useCallback(
    (pageIndex: number) => {
      const boundedPageIndex = Math.max(
        0,
        Math.min(Math.max(0, enginePages.length - 1), pageIndex),
      );
      void Haptics.selectionAsync();
      canvasRef.current?.scrollToPage(boundedPageIndex, true);
      setCurrentPageIndex(boundedPageIndex);
      setSelection(null);
      setToolPopover(null);
      setIsPageSidebarOpen(false);
    },
    [enginePages.length],
  );

  const pageEditBusyRef = useRef(false);
  const deletePage = useCallback(async (pageIndex: number) => {
    const canvas = canvasRef.current;
    if (!id || !canvas || pageEditBusyRef.current) return;
    pageEditBusyRef.current = true;
    setSelection(null);
    setToolPopover(null);
    try {
      // Save first: the deletion reloads the canvas from the saved result.
      if (!await flushNow()) throw new Error('The note could not be saved before deleting a page');
      const next = await history.runAfterOverlayHistory(async () => {
        const merged = await readMergedNotebook(canvas, { flushHistory: false });
        const updated = removeNotebookPage(merged, pageIndex, metadata?.backgroundType === 'pdf');
        const result = await saveNoteBody(id, updated);
        if (!result.ok) throw new Error('Note body storage did not complete successfully.');
        return updated;
      });
      if (!isMountedRef.current) return;
      await applyNotebookData(next);
      const target = Math.min(pageIndex, next.pages.length - 1);
      canvasRef.current?.scrollToPage(target, false);
      setCurrentPageIndex(target);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (error) {
      if (__DEV__) console.warn('[NoteScreen] delete page failed', error);
      Alert.alert(t.editor.deletePageFailed, t.common.pleaseTryAgain);
    } finally {
      pageEditBusyRef.current = false;
    }
  }, [applyNotebookData, flushNow, history.runAfterOverlayHistory, id, metadata?.backgroundType, readMergedNotebook]);

  const confirmDeletePage = useCallback((pageIndex: number) => {
    Alert.alert(t.editor.deletePageTitle(pageIndex + 1), t.editor.deletePageMessage, [
      { text: t.common.cancel, style: 'cancel' },
      { text: t.common.delete, style: 'destructive', onPress: () => void deletePage(pageIndex) },
    ]);
  }, [deletePage]);

  const handleAddPage = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    void canvas.addPage({ force: true, scroll: true }).then(() => {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      setIsPageSidebarOpen(false);
    }).catch(error => {
      if (__DEV__) console.warn('[NoteScreen] add page failed', error);
    });
  }, []);

  const handlePullProgress = useCallback((progress: number) => {
    pullIndicatorRef.current?.setProgress(progress);
    const armed = progress >= 1;
    if (armed && !pullArmedRef.current) void Haptics.selectionAsync();
    pullArmedRef.current = armed;
  }, []);

  const handlePullPastEnd = useCallback(() => {
    pullArmedRef.current = false;
    const canvas = canvasRef.current;
    if (!canvas) return;
    void canvas.addPage({ force: true, scroll: true }).then(() => {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    }).catch(error => {
      if (__DEV__) console.warn('[NoteScreen] pull to add page failed', error);
    });
  }, []);

  const handlePencilDoubleTap = useCallback(() => {
    if (toolState.toolType === 'eraser') {
      selectTool(lastPenToolRef.current);
    } else {
      selectTool('eraser');
    }
  }, [selectTool, toolState.toolType]);

  const mutateOverlay = useCallback(
    (
      pageIndex: number,
      updater: (state: PageOverlayState) => PageOverlayState,
    ) => {
      const pageId = enginePagesRef.current[pageIndex]?.id;
      if (!pageId) return;
      history.setOverlayPages(pages => pages.map(page => page.id === pageId
        ? {...page, ...updater(overlayFromPage(page))} : page));
      scheduleAutosave();
    },
    [history.setOverlayPages, scheduleAutosave],
  );

  const applyInsertedImage = useCallback(
    async (picked: PickedImageResult, viewport: ReturnType<typeof store.getSnapshot>) => {
      const pageCount = enginePagesRef.current.length;
      if (!pageCount) throw new Error('No page available for image');
      const aspect = picked.width / Math.max(1, picked.height);
      const maxDim = 360;
      let w = picked.width;
      let h = picked.height;
      if (w > maxDim) {
        w = maxDim;
        h = w / aspect;
      }
      if (h > maxDim) {
        h = maxDim;
        w = h * aspect;
      }
      const { pageIndex: pageIdx, x, y } = insertImagePosition(viewport, PAGE_WIDTH, PAGE_HEIGHT,
        pageCount, CONTENT_PADDING, w, h, currentPageIndex);
      const zIndex = Array.from(overlayMapRef.current.values()).reduce(
        (highest, overlay) => overlay.insertedElements.reduce((value, asset) => Math.max(value, asset.zIndex ?? 0), highest), 0,
      ) + 1;
      const canvas = canvasRef.current;
      if (Platform.OS === 'ios' && !canvas) throw new Error('Ink canvas is unavailable');
      const layerOrder = Platform.OS === 'ios' ? await canvas!.reserveLayerOrder() : undefined;
      const element: InsertedElement = {
        id: insertedElementId(),
        type: 'image',
        x,
        y,
        width: w,
        height: h,
        aspectRatio: aspect,
        rotation: 0,
        layerOrder,
        sourceUri: picked.uri,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      mutateOverlay(pageIdx, (state) => ({
        ...state,
        insertedElements: [
          ...state.insertedElements,
          {
            ...element,
            zIndex,
          },
        ],
      }));
      setSelection({ type: 'image', pageIndex: pageIdx, id: element.id });
    },
    [currentPageIndex, mutateOverlay],
  );

  const pendingPicker = useRef<'library' | 'camera' | null>(null);
  const presentPicker = async () => {
    const source = pendingPicker.current;
    pendingPicker.current = null;
    if (!source || !id) return;
    try {
      // A full-screen camera can change layout or orientation while the note is hidden.
      const viewport = store.getSnapshot();
      const picked = await (source === 'camera' ? pickFromCamera(id) : pickFromLibrary(id));
      if (!picked || !isMountedRef.current) return;
      await applyInsertedImage(picked, viewport);
      selectTool('select');
    } catch (error) {
      if (!isMountedRef.current) return;
      if (error instanceof Error && error.message === 'camera-access-denied') {
        Alert.alert(t.editor.takePhoto, t.editor.cameraAccess, [
          { text: t.common.cancel, style: 'cancel' },
          { text: t.editor.cameraSettings, onPress: () => void Linking.openSettings().catch(() =>
            Alert.alert(t.editor.takePhoto, t.common.pleaseTryAgain)) },
        ]);
      } else {
        if (__DEV__) console.warn('[NoteScreen] image insertion failed', error);
        Alert.alert(t.editor.insertImageTitle, t.common.pleaseTryAgain);
      }
    }
  };
  const requestPicker = (source: 'library' | 'camera') => {
    // UIKit cannot present the picker while the action sheet is dismissing.
    pendingPicker.current = source;
    if (Platform.OS !== 'ios') void presentPicker();
  };

  const handleCreateTextBox = useCallback(
    async (pageIndex: number, box: InkTextBox): Promise<boolean> => {
      let layerOrder: number | undefined;
      if (Platform.OS === 'ios') {
        try {
          const canvas = canvasRef.current;
          if (!canvas) throw new Error('Ink canvas is unavailable');
          layerOrder = await canvas.reserveLayerOrder();
        } catch { Alert.alert(t.common.pleaseTryAgain); return false; }
      }
      mutateOverlay(pageIndex, (state) => ({
        ...state,
        textBoxes: [...state.textBoxes, { ...box, layerOrder }],
      }));
      // With manual pages, a text box on the last page never adds one.
      const needsTrailingBlankPage = autoAddPages && pageIndex >= enginePages.length - 1;
      const ensureTrailingBlankPage = needsTrailingBlankPage
        ? canvasRef.current?.addPage({ force: true, scroll: false })
        : Promise.resolve();
      void ensureTrailingBlankPage?.finally(() => {
        // Wait for the keyboard and its layout resize before positioning the
        // active line. This preserves the user's current page position.
        setTimeout(() => {
          canvasRef.current?.revealPagePosition(pageIndex, box.y, true);
        }, 250);
      });
      return true;
    },
    [autoAddPages, enginePages.length, mutateOverlay],
  );

  const handleUpdateTextBox = useCallback(
    (pageIndex: number, boxId: string, patch: Partial<InkTextBox>) => {
      mutateOverlay(pageIndex, (state) => ({
        ...state,
        textBoxes: state.textBoxes.map((b) =>
          b.id === boxId ? { ...b, ...patch } : b,
        ),
      }));
    },
    [mutateOverlay],
  );

  const handleRemoveTextBox = useCallback(
    (pageIndex: number, boxId: string) => {
      mutateOverlay(pageIndex, (state) => ({
        ...state,
        textBoxes: state.textBoxes.filter((b) => b.id !== boxId),
      }));
    },
    [mutateOverlay],
  );

  const handleUpdateInsertedElement = useCallback(
    (pageIndex: number, elementId: string, patch: Partial<InsertedElement>) => {
      const apply = (layerOrder?: number) => {
        const now = new Date().toISOString();
        mutateOverlay(pageIndex, (state) => ({
          ...state,
          insertedElements: state.insertedElements.map((el) =>
            el.id === elementId ? { ...el, ...patch, ...(layerOrder !== undefined ? {layerOrder} : {}), updatedAt: now } : el,
          ),
        }));
      };
      if (Platform.OS !== 'ios' || patch.zIndex === undefined) { apply(); return; }
      const minZIndex = Array.from(overlayMapRef.current.values()).reduce(
        (minimum, overlay) => overlay.insertedElements.reduce((value, asset) => Math.min(value, asset.zIndex ?? 0), minimum), 0,
      );
      if (patch.zIndex < minZIndex) { apply(0); return; }
      const canvas = canvasRef.current;
      if (!canvas) { Alert.alert(t.common.pleaseTryAgain); return; }
      void canvas.reserveLayerOrder().then(apply).catch(() => Alert.alert(t.common.pleaseTryAgain));
    },
    [mutateOverlay],
  );

  const handleDuplicateInsertedElement = useCallback(
    async (pageIndex: number, elementId: string) => {
      const page = enginePages[pageIndex];
      if (!page) return;
      const state = overlayMapRef.current.get(page.id) ?? emptyOverlay();
      const element = state.insertedElements.find((el) => el.id === elementId);
      if (!element) return;

      let layerOrder: number | undefined;
      if (Platform.OS === 'ios') {
        try {
          const canvas = canvasRef.current;
          if (!canvas) throw new Error('Ink canvas is unavailable');
          layerOrder = await canvas.reserveLayerOrder();
        } catch { Alert.alert(t.common.pleaseTryAgain); return; }
      }

      const now = new Date().toISOString();
      const nextId = insertedElementId();
      const maxZIndex = Array.from(overlayMapRef.current.values()).reduce(
        (highest, overlay) => overlay.insertedElements.reduce(
          (value, asset) => Math.max(value, asset.zIndex ?? 0), highest,
        ), 0,
      );
      const duplicated: InsertedElement = {
        ...element,
        id: nextId,
        ...duplicateAssetPosition(element, pageIndex, PAGE_WIDTH, PAGE_HEIGHT, enginePages.length),
        zIndex: maxZIndex + 1,
        layerOrder,
        createdAt: now,
        updatedAt: now,
      };

      mutateOverlay(pageIndex, (current) => ({
        ...current,
        insertedElements: [...current.insertedElements, duplicated],
      }));
      setSelection({ type: 'image', pageIndex, id: nextId });
    },
    [enginePages, mutateOverlay],
  );

  const handleRemoveInsertedElement = useCallback(
    (pageIndex: number, elementId: string) => {
      mutateOverlay(pageIndex, (state) => ({
        ...state,
        insertedElements: state.insertedElements.filter((el) => el.id !== elementId),
      }));
    },
    [mutateOverlay],
  );

  const handleRename = useCallback(
    async (value: string) => {
      if (!id) {
        setAction(null);
        return;
      }
      try {
        const next = await renameNote(id, value);
        if (next && isMountedRef.current) setMetadata(next);
      } catch (error) {
        if (__DEV__) console.warn('[NoteScreen] rename failed', error);
      }
      setAction(null);
    },
    [id],
  );

  const handleLineSpacing = useCallback(async (value: LineSpacing) => {
    if (!id || lineSpacingBusyRef.current) return;
    lineSpacingBusyRef.current = true;
    setLineSpacingBusy(true);
    try {
      const next = await setNoteLineSpacing(id, value);
      if (!next) throw new Error('Note not found');
      if (isMountedRef.current) setMetadata(next);
    } catch (error) {
      if (__DEV__) console.warn('[NoteScreen] line spacing update failed', error);
      Alert.alert(t.editor.statusError, t.common.pleaseTryAgain);
    } finally {
      lineSpacingBusyRef.current = false;
      if (isMountedRef.current) setLineSpacingBusy(false);
    }
  }, [id]);

  const pendingExport = useRef<number[] | null>(null);
  const handleExport = useCallback(async (pageIndexes?: number[]) => {
    if (!id || !canvasRef.current || isExporting) return;
    setIsExporting(true);
    try {
      await flushNow();
      const merged = await readMergedNotebook(canvasRef.current);
      const filename = (metadata?.title || 'note').replace(/[^\w\s.-]/g, '_');
      const result = await exportNotebookAsPdf({
        data: merged,
        pdfBackgroundUri: metadata?.pdfUri ?? null,
        backgroundType: paperBackgroundType(metadata?.backgroundType ?? 'plain', metadata?.lineSpacing),
        filename,
        pageIndexes,
      });
      if (!result.ok) {
        Alert.alert(
          t.editor.exportFailedTitle,
          result.error ?? t.editor.exportFailedBody,
        );
      }
    } catch (error) {
      if (__DEV__) console.warn('[NoteScreen] export failed', error);
      Alert.alert(t.editor.exportFailedTitle, t.editor.exportFailedBody);
    } finally {
      if (isMountedRef.current) setIsExporting(false);
    }
  }, [
    flushNow,
    id,
    isExporting,
    readMergedNotebook,
    metadata?.pdfUri,
    metadata?.backgroundType,
    metadata?.lineSpacing,
    metadata?.title,
  ]);

  const navigateHome = useCallback(() => {
    exitRef.current = 'navigating';
    cancelPendingAutosave();
    setAutosaveEnabled(false);
    try {
      if (onClosed) onClosed(); else router.replace('/');
    } catch (error) {
      exitRef.current = 'editing';
      if (__DEV__) console.warn('[NoteScreen] navigation failed', error);
    }
  }, [cancelPendingAutosave, onClosed, router]);

  // Save-then-leave. On failure the user chooses: retry, stay, or explicitly
  // discard. The named function expression lets the retry button re-invoke it.
  const attemptSaveAndLeave = useCallback(async function attempt(): Promise<void> {
    const saved = await flushWithRecording();
    if (!isMountedRef.current) return;
    if (saved) {
      if (beforeLeave && !await beforeLeave()) {
        exitRef.current = 'editing';
        return;
      }
      navigateHome();
      return;
    }
    Alert.alert(
      t.editor.saveFailedTitle,
      t.editor.saveFailedBody,
      [
        { text: t.editor.tryAgain, onPress: () => void attempt() },
        {
          text: t.editor.leaveAnyway,
          style: 'destructive',
          onPress: () => {
            void (async () => {
              if (!beforeLeave || await beforeLeave()) navigateHome();
              else exitRef.current = 'editing';
            })();
          },
        },
        {
          text: t.editor.stay,
          style: 'cancel',
          onPress: () => {
            exitRef.current = 'editing';
          },
        },
      ],
    );
  }, [beforeLeave, flushWithRecording, navigateHome]);

  const handleBack = useCallback(async () => {
    if (exitRef.current !== 'editing') return;
    exitRef.current = 'confirming';
    Keyboard.dismiss();
    setAction(null);
    setSelection(null);
    setToolPopover(null);
    void Haptics.selectionAsync();
    if (!isMountedRef.current) return;
    await attemptSaveAndLeave();
  }, [attemptSaveAndLeave]);

  useFocusEffect(
    useCallback(() => {
      cancelThumbnailRepairs();
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        void handleBack();
        return true;
      });
      return () => subscription.remove();
    }, [handleBack]),
  );

  const headerHeight = insets.top + EDITOR_HEADER_BAR_HEIGHT;

  const pagesForOverlay = useMemo(() => {
    return enginePages.map((page) => {
      const overlay = overlayMap.get(page.id);
      if (!overlay) return page;
      return {
        ...page,
        textBoxes: overlay.textBoxes,
        insertedElements: overlay.insertedElements,
      };
    });
  }, [enginePages, overlayMap]);
  const hasSelectableImages = useMemo(() => pagesForOverlay.some(page =>
    (page.insertedElements ?? []).some(element => Boolean(element.sourceUri ?? element.renderedImageUri))),
  [pagesForOverlay]);

  const handleImageFingerTap = useCallback((event: {nativeEvent: {locationX: number; locationY: number}}) => {
    const hit = imageAtContentPoint(pagesForOverlay,
      {x: event.nativeEvent.locationX, y: event.nativeEvent.locationY},
      {pageWidth: PAGE_WIDTH, pageHeight: PAGE_HEIGHT, contentPadding: CONTENT_PADDING,
        containerWidth: store.getSnapshot()?.containerWidth ?? viewportWidth});
    if (!hit) return;
    selectTool('select');
    setSelection({type: 'image', pageIndex: hit.pageIndex, id: hit.id});
  }, [pagesForOverlay, selectTool, store, viewportWidth]);

  const voiceSeekTap = voice.active ? voice.seekToStrokeTime : null;
  const handleVoiceTap = useCallback((event: {nativeEvent: {locationX: number; locationY: number}}) => {
    const canvas = canvasRef.current;
    const hit = pagePointForContentTap({x: event.nativeEvent.locationX, y: event.nativeEvent.locationY},
      pagesForOverlay.length, {pageWidth: PAGE_WIDTH, pageHeight: PAGE_HEIGHT, contentPadding: CONTENT_PADDING,
        containerWidth: store.getSnapshot()?.containerWidth ?? viewportWidth});
    if (!canvas || !hit || !voiceSeekTap) { if (hasSelectableImages) handleImageFingerTap(event); return; }
    void canvas.strokeTimeAt(hit.pageIndex, hit.x, hit.y, 16).then(time => {
      if (time !== null && voiceSeekTap(time)) { void Haptics.selectionAsync(); return; }
      if (hasSelectableImages) handleImageFingerTap(event);
    }).catch(() => undefined);
  }, [handleImageFingerTap, hasSelectableImages, pagesForOverlay.length, store, viewportWidth, voiceSeekTap]);

  const documentImageLayersJSON = useMemo(() => {
    if (Platform.OS !== 'ios') return undefined;
    const interactive = ['select', 'text', 'insert'].includes(toolState.toolType);
    return JSON.stringify(documentVisualLayers(pagesForOverlay, PAGE_HEIGHT, selection, interactive, authored => {
      const displayColor = inkDisplayColor(authored, paperAppearance);
      const color = processColor(displayColor);
      return typeof color === 'number' ? color >>> 0 : 0xff000000;
    }, currentPageIndex, PixelRatio.get()));
  }, [currentPageIndex, pagesForOverlay, selection, paperAppearance, toolState.toolType]);

  const overlayTouchRects = useMemo(() => selectedOverlayTouchRects(pagesForOverlay, selection,
    {pageWidth: PAGE_WIDTH, pageHeight: PAGE_HEIGHT, contentPadding: CONTENT_PADDING,
      containerWidth: store.getSnapshot()?.containerWidth ?? viewportWidth}),
    [pagesForOverlay, selection, store, viewportWidth]);

  if (!id) {
    return (
      <View style={[styles.flex, { backgroundColor: theme.colors.background }]} />
    );
  }

  if (bodyLoadFailed) {
    return (
      <View
        style={[
          styles.flex,
          styles.center,
          { backgroundColor: theme.colors.background, padding: spacing.xl },
        ]}
      >
        <Text style={[typography.title, { color: theme.colors.text, textAlign: 'center' }]}>
          {t.editor.couldNotOpenTitle}
        </Text>
        <Text
          style={[
            typography.callout,
            {
              color: theme.colors.textSecondary,
              marginTop: spacing.xs,
              textAlign: 'center',
              maxWidth: 320,
            },
          ]}
        >
          {t.editor.couldNotOpenBody}
        </Text>
        <Pressable
          onPress={retryLoad}
          style={[styles.errorButton, { backgroundColor: theme.colors.accent }]}
        >
          <Text style={[typography.headline, styles.errorButtonLabel]}>{t.editor.tryAgain}</Text>
        </Pressable>
        <Pressable
          onPress={() => void handleBack()}
          style={[styles.errorButton, { backgroundColor: theme.colors.surfaceMuted }]}
        >
          <Text style={[typography.headline, { color: theme.colors.text }]}>
            {t.editor.backToLibrary}
          </Text>
        </Pressable>
        <Pressable onPress={startBlankAfterLoadFailure} style={styles.errorTextButton}>
          <Text style={[typography.subhead, { color: theme.colors.destructive }]}>
            {t.editor.startBlankLink}
          </Text>
        </Pressable>
      </View>
    );
  }

  if (loading) {
    return (
      <View
        style={[styles.flex, styles.center, { backgroundColor: theme.colors.background }]}
      >
        <ActivityIndicator color={theme.colors.accent} />
      </View>
    );
  }

  return (
    <View style={[styles.flex, { backgroundColor: theme.colors.background }]}>
      <EditorHeader
        title={metadata?.title ?? t.common.untitled}
        status={autosaveStatus}
        currentPage={currentPageIndex}
        pageCount={Math.max(1, enginePages.length)}
        isExporting={isExporting}
        isPageSidebarOpen={isPageSidebarOpen}
        onBack={() => void handleBack()}
        onRename={() => setAction({ kind: 'rename' })}
        onTogglePageSidebar={() => setIsPageSidebarOpen((value) => !value)}
        onExport={() => void handleExport()}
        onPreferences={() => { setToolPopover(null); setAction({ kind: 'preferences' }); }}
        onSplit={onSplit}
        closePane={Boolean(onClosed)}
        isRecording={voice.phase === 'recording'}
        onToggleRecording={() => {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          if (voice.phase === 'recording') void voice.stopRecording();
          else if (voice.phase === 'idle') { voice.close(); void voice.startRecording(); }
        }}
      />

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.canvasArea}
      >
        <InfiniteInkCanvas
          displayAppearance={paperAppearance}
          ref={canvasRef}
          // White paper in a dark app sits on the app's own background.
          style={theme.isDark && paperAppearance === 'light'
            ? [styles.flex, { backgroundColor: theme.colors.background }] : styles.flex}
          initialPageCount={1}
          minScale={0.25}
          renderBackend={Platform.OS === "ios" ? "ganesh" : "cpu"}
          contentPadding={CONTENT_PADDING}
          blockedTouchRects={overlayTouchRects}
          documentImageLayersJSON={documentImageLayersJSON}
          pageWidth={PAGE_WIDTH}
          pageHeight={PAGE_HEIGHT}
          toolState={toolState}
          holdToShapeEnabled={holdToShape}
          fitToWidth
          autoAppendPages={autoAddPages}
          onPullPastEndProgress={handlePullProgress}
          onPullPastEnd={handlePullPastEnd}
          backgroundType={paperBackgroundType(metadata?.backgroundType ?? 'plain', metadata?.lineSpacing)}
          pdfBackgroundBaseUri={pdfRenderUri}
          fingerDrawingEnabled={fingerDrawingEnabled}
          onContentTap={!fingerDrawingEnabled && !['select', 'text', 'insert'].includes(toolState.toolType)
            ? (voice.active ? handleVoiceTap : hasSelectableImages ? handleImageFingerTap : undefined) : undefined}
          recordInkTimes={voice.recordInkTimes}
          inkPlayback={voice.inkPlayback}
          onReady={handleCanvasReady}
          onError={handleCanvasLoadError}
          onDrawingChange={handleDrawingChange}
          onStrokeEnd={tool => {
            if (returnToPen && tool === 'eraser') selectToolIfActive('eraser', 'pen');
          }}
          onExternalEdit={payload => history.handleHistoryDrawingChange({nativeEvent: {externalEdit: {payload}}})}
          onHistoryAction={historyAction => history.handleHistoryDrawingChange({nativeEvent: {historyAction}})}
          onCurrentPageChange={handleCurrentPageChange}
          onPagesChange={handlePagesChange}
          onPencilDoubleTap={handlePencilDoubleTap}
          overlay={
            <OverlayLayer
              nativeImages={Platform.OS === 'ios'}
              store={store}
              pages={pagesForOverlay}
              pageWidth={PAGE_WIDTH}
              pageHeight={PAGE_HEIGHT}
              activeTool={toolState.toolType as ToolDescriptor['type']}
              activeColor={toolState.color}
              selection={selection}
              onSelectionChange={setSelection}
              onCreateTextBox={handleCreateTextBox}
              onUpdateTextBox={handleUpdateTextBox}
              onRemoveTextBox={handleRemoveTextBox}
              onUpdateInsertedElement={handleUpdateInsertedElement}
              onDuplicateInsertedElement={handleDuplicateInsertedElement}
              onRemoveInsertedElement={handleRemoveInsertedElement}
              onCreateTextBoxId={textBoxId}
            />
          }
          onTransformChange={handleTransform}
        />
        <PullToAddPageIndicator ref={pullIndicatorRef} bottomInset={insets.bottom} />
        <RecordingsBar voice={voice} bottomInset={insets.bottom} />
      </KeyboardAvoidingView>

      <FloatingToolbar
        historyEnabled={nativeContentReady}
        activeTool={toolState.toolType as ToolDescriptor['type']}
        toolColors={toolColors}
        topInset={headerHeight}
        containerWidth={isSplit ? paneWidth : undefined}
        screenOffsetX={screenOffsetX}
        fingerDrawingEnabled={fingerDrawingEnabled}
        onToggleFingerDrawing={() => {
          void Haptics.selectionAsync();
          setFingerDrawingEnabled((value) => !value);
        }}
        onToolPress={handleToolPress}
        onToolLongPress={handleToolLongPress}
        onUndo={handleUndo}
        onRedo={handleRedo}
      />

      <PageSidebar
        visible={isPageSidebarOpen}
        pages={pagesForOverlay}
        backgroundType={paperBackgroundType(metadata?.backgroundType ?? 'plain', metadata?.lineSpacing)}
        pdfUri={metadata?.pdfUri}
        currentPage={currentPageIndex}
        topInset={headerHeight}
        bottomInset={insets.bottom}
        onClose={() => setIsPageSidebarOpen(false)}
        onJumpToPage={handleJumpToPage}
        onExtract={isExporting ? undefined : () => setAction({ kind: 'exportPages' })}
        onDeletePage={confirmDeletePage}
        onAddPage={handleAddPage}
      />

      <ToolSettingsPopover
        visible={toolPopover !== null}
        toolType={(toolPopover?.descriptor.type ?? 'pen') as ToolDescriptor['type']}
        width={toolState.width}
        color={toolState.color}
        eraserMode={toolState.eraserMode}
        anchor={
          toolPopover
            ? {
                screenX: toolPopover.anchor.screenX,
                screenY: toolPopover.anchor.screenY,
                width: toolPopover.anchor.width,
                height: toolPopover.anchor.height,
                dockedEdge: toolPopover.anchor.dockedEdge,
              }
            : null
        }
        onChange={handleChangeToolSettings}
        onClose={() => setToolPopover(null)}
      />

      <PreferencesSheet visible={action?.kind === 'preferences'} onClose={() => setAction(null)}
        noteLineSpacing={metadata?.backgroundType === 'lined' ? resolveLineSpacing(metadata.lineSpacing) : undefined}
        onNoteLineSpacingChange={value => void handleLineSpacing(value)} lineSpacingBusy={lineSpacingBusy} />

      <ItemActionsMenu
        visible={action?.kind === 'insertImage'}
        title={t.editor.insertImageTitle}
        onDismiss={() => void presentPicker()}
        actions={[
          {
            key: 'library',
            label: t.editor.chooseFromPhotos,
            onPress: () => requestPicker('library'),
          },
          {
            key: 'camera',
            label: t.editor.takePhoto,
            onPress: () => requestPicker('camera'),
          },
        ]}
        onClose={() => {
          setAction(null);
          selectTool('pen');
        }}
      />

      <RenameDialog
        visible={action?.kind === 'exportPages'}
        title={`${t.editor.exportA11y} PDF · ${t.editor.pagesTitle} (1–${enginePages.length})`}
        initialValue={String(currentPageIndex + 1)}
        placeholder="1, 3-5, 8"
        confirmLabel={t.editor.exportA11y}
        validate={value => !!pageSelection(value, enginePages.length)}
        hint={t.editor.pageRangeHint}
        onDismiss={() => {
          const indexes = pendingExport.current;
          pendingExport.current = null;
          if (indexes) void handleExport(indexes);
        }}
        onCancel={() => setAction(null)}
        onConfirm={value => {
          const indexes = pageSelection(value, enginePages.length);
          if (!indexes) return;
          setAction(null);
          if (Platform.OS === 'ios') pendingExport.current = indexes;
          else void handleExport(indexes);
        }}
      />

      <RenameDialog
        visible={action?.kind === 'rename'}
        title={t.library.renameNoteTitle}
        initialValue={metadata?.title ?? ''}
        placeholder={t.library.noteTitlePlaceholder}
        onCancel={() => setAction(null)}
        onConfirm={(value) => void handleRename(value)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  canvasArea: { flex: 1, overflow: 'hidden', position: 'relative' },
  errorButton: {
    marginTop: spacing.lg,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xxl,
    borderRadius: 12,
    minWidth: 220,
    alignItems: 'center',
  },
  errorButtonLabel: { color: '#FFFFFF' },
  errorTextButton: {
    marginTop: spacing.xl,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
  },
});
