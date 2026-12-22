import { ExportProgressPanel } from '../../src/components/editor/ExportProgressPanel';
import { ExportProgress } from '../../src/services/exportProgress';
import { useNotebookOptions } from '../../src/notebookTools/preferences';
import { useAnnotationsHidden } from '../../src/notebookTools/annotationVisibility';
import { AnnotationsHiddenBanner } from '../../src/components/editor/AnnotationsHiddenBanner';
import { resolveInkDisplayAppearance, inkDisplayColor } from '@mathnotes/mobile-ink';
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
import type { ToolbarAnchorResolver, ToolbarButtonAnchor } from '../../src/components/editor/FloatingToolbar';
import { EditorToolbar } from '../../src/components/editor/EditorToolbar';
import type { HighlighterTip, PenPreset } from '../../src/toolbar/penPresets';
import { usePencilActions } from '../../src/pencil/usePencilActions';
import { useToolHistory } from '../../src/pencil/useToolHistory';
import { eraserReturnTool } from '../../src/pencil/pencilActions';
import { reportVoiceFailure, stopVoiceRecordingFor } from '../../src/notebookTools/voiceRecorder';
import { PageSidebar } from '../../src/components/editor/PageSidebar';
import { SplitNotePicker } from '../../src/components/editor/SplitNotePicker';
import { useNoteTabNavigation } from '../../src/editorTabs/useNoteTabNavigation';
import type { NoteTabActions } from '../../src/editorTabs/NoteTabStrip';
import { useKeepScreenAwake } from '../../src/hooks/useKeepScreenAwake';
import { ItemActionsMenu } from '../../src/components/library/ItemActionsMenu';
import { RenameDialog } from '../../src/components/library/RenameDialog';
import { AddPageSheet } from '../../src/components/editor/AddPageSheet';
import { OverlayLayer, type OverlaySelection } from '../../src/components/editor/OverlayLayer';
import { useTheme } from '../../src/hooks/useTheme';
import { usePreferences } from '../../src/hooks/Preferences';
import { useToolState } from '../../src/hooks/useToolState';
import { useAutosave, type AutosaveStatus } from '../../src/hooks/useAutosave';
import { useNoteSearch } from '../../src/hooks/useNoteSearch';
import type { NoteFindRequest } from '../../src/hooks/useNoteFind';
import { useViewportTransformStore } from '../../src/hooks/useViewportTransform';
import {
  cancelThumbnailRepairs,
  getNote,
  readSavedNote,
  renameNote,
  saveNoteBody,
} from '../../src/services/notesRepo';
import { createEmptyNotebookData } from '../../src/services/noteBodyStorage';
import { androidHasStylus } from '../../src/services/inputDevicesModule';
import {
  pickFromCamera,
  pickFromLibrary,
  type PickedImageResult,
} from '../../src/services/imageInsertStorage';
import { pageSelection } from '../../src/utils/pageSelection';
import { exportNotebookAsPdf } from '../../src/services/exportService';
import { sanitizeComponent } from '../../src/services/portable/fileNames';
import { resolvePdfRenderUri } from '../../src/services/pdfUtilsModule';
import { recordSuccessfulNoteSave } from '../../src/services/lifecycleService';
import { duplicateAssetPosition } from '../../src/utils/continuousAssets';
import { assetArea, confinementForDirection } from '../../src/utils/assetConfinement';
import { documentVisualLayers, imageAtContentPoint } from '../../src/utils/visualLayerOrder';
import { insertImagePosition } from '../../src/utils/insertImagePosition';
import { pagePaper, paperTypeForNewPage } from '../../src/utils/paperSpacing';
import { textBoxId, insertedElementId } from '../../src/utils/id';
import { trashedPageEntry } from '../../src/components/editor/trashedPageEntry';
import { saveTrashedPage } from '../../src/services/pageTrashStore';
import { removeTrashedPage } from '../../src/services/trash';
import { spacing } from '../../src/theme/spacing';
import { t } from '../../src/i18n';
import { typography } from '../../src/theme/typography';
import type { NoteMetadata, PagePaperType } from '../../src/types/note';
import { TOOL_BY_TYPE, type SupportedTool, type ToolDescriptor } from '../../src/utils/toolPalette';
import { PAGE_LAYOUT_WIDTH, canChangePageSize, pageLayout, resolvePageSize } from '../../src/utils/pageSize';
import { useNotePageSize } from '../../src/components/editor/useNotePageSize';
import { useNotePaper } from '../../src/components/editor/useNotePaper';
import { useZoomLock } from '../../src/components/editor/useZoomLock';
import { useCanvasKeyboardAvoidance } from '../../src/components/editor/useCanvasKeyboardAvoidance';

const CONTENT_PADDING = 16;
const PAGE_WIDTH = PAGE_LAYOUT_WIDTH;
const FINGER_DRAWING_PREF_KEY = 'opennotes.editor.fingerDrawingEnabled';

type EditorAction =
  | { kind: 'insertImage' }
  | { kind: 'addPage' }
  | { kind: 'exportPages' }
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
  // Many Android tablets ship without a pen; stylus-only by default there
  // would leave the canvas unable to draw.
  if (Platform.OS === 'android' && !androidHasStylus) return true;
  return Math.min(width, height) < 768;
}

export default function NoteScreen() {
  const { id, find, page } = useLocalSearchParams<{ id: string; find?: string; page?: string }>();
  const initialFind = useMemo(() => find ? { query: find, pageIndex: page && Number.isInteger(Number(page)) ? Number(page) : null } : null,
    [find, page]);
  const { width } = useWindowDimensions();
  const [workspaceWidth, setWorkspaceWidth] = useState(width);
  const [secondId, setSecondId] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const secondFlush = useRef<(() => Promise<boolean>) | null>(null);
  const primaryFlush = useRef<(() => Promise<boolean>) | null>(null);
  const closePicker = useCallback(() => setPicking(false), []);
  const closeSecond = useCallback(() => { secondFlush.current = null; setSecondId(null); }, []);
  const tabs = useNoteTabNavigation({ id, primaryFlush, secondId, secondFlush, closeSecond });
  useKeepScreenAwake();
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
      <NotePane key={id} id={id} initialFind={initialFind} paneWidth={paneWidth} isSplit={Boolean(secondId)} onSplit={!secondId && workspaceWidth >= 720 ? () => setPicking(true) : undefined}
        beforeLeave={beforeLeave} flushRef={primaryFlush} tabs={tabs} />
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

function NotePane({ id, initialFind = null, paneWidth, isSplit = false, screenOffsetX = 0, onSplit, onClosed, beforeLeave, flushRef, tabs }: {
  id: string; initialFind?: NoteFindRequest | null; paneWidth: number; isSplit?: boolean; screenOffsetX?: number; onSplit?: () => void;
  onClosed?: () => void; beforeLeave?: () => Promise<boolean>;
  flushRef?: React.MutableRefObject<(() => Promise<boolean>) | null>;
  tabs?: NoteTabActions;
}) {
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: viewportHeight } = useWindowDimensions();
  const viewportWidth = paneWidth;
  const { darkPaper, pull } = useNotebookOptions(theme.isDark);
  const [changingPages, setChangingPages] = useState(false);
  const pageLock = useRef(false);

  const canvasRef = useRef<ContinuousDocumentCanvasRef | null>(null);
  const pendingBodyRef = useRef<SerializedNotebookData | null>(null);
  const canvasReadyRef = useRef(false);
  const isMountedRef = useRef(true);
  // Exit flow state: 'editing' (normal), 'confirming' (final save running or
  // its failure dialog showing), 'navigating' (leaving; UI updates frozen).
  const exitRef = useRef<'editing' | 'confirming' | 'navigating'>('editing');
  const fingerDrawingPrefLoadedRef = useRef(false);
  const storedPreviewByPageIdRef = useRef(new Map<string, PagePreviewSnapshot>());

  const [metadata, setMetadata] = useState<NoteMetadata | null>(null);
  const pageSize = useMemo(() => resolvePageSize(metadata?.pageSize), [metadata?.pageSize]);
  const PAGE_HEIGHT = pageLayout(pageSize).height;
  /** The canvas geometry search maps page points through; matches the canvas props. */
  const searchLayout = useMemo(() => ({ pageWidth: PAGE_WIDTH, pageHeight: PAGE_HEIGHT, contentPadding: CONTENT_PADDING }),
    [PAGE_HEIGHT]);
  const [pdfRenderUri, setPdfRenderUri] = useState<string>();
  const [enginePages, setEnginePages] = useState<NotebookPage[]>([]);
  const enginePagesRef = useRef(enginePages);
  const updateEnginePages = useCallback((pages: NotebookPage[]) => {
    enginePagesRef.current = pages;
    setEnginePages(pages);
  }, []);
  const isMounted = useCallback(() => isMountedRef.current, []);
  const notePaper = useNotePaper({ id, metadata, pages: enginePages, onChanged: setMetadata, isMounted });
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
  const [exportJob, setExportJob] = useState<ExportProgress | null>(null);
  const activeExport = useRef<ExportProgress | null>(null);
  const isExporting = exportJob !== null;
  const cancelExport = useCallback(() => {
    const job = activeExport.current;
    if (!job || job.step.sharing) return;
    job.cancelled = true;
    activeExport.current = null;
    setExportJob(null);
  }, []);
  useEffect(() => () => {
    if (activeExport.current) activeExport.current.cancelled = true;
  }, [id]);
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

  const { toolState, setToolState, selectTool, selectToolIfActive, applyToolSettings, toolColors } = useToolState();
  const toolHistory = useToolHistory(toolState.toolType as SupportedTool);
  const toolbarAnchorRef = useRef<ToolbarAnchorResolver | null>(null);
  const { returnToPen, holdToShape, smoothing, pageDirection, confirmTrash } = usePreferences();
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

  /** The live document with every page's text boxes and images merged in. */
  const readMergedDocument = useCallback(async (): Promise<SerializedNotebookData> => {
    const canvas = canvasRef.current;
    if (!canvas) throw new Error('Ink canvas is unavailable');
    await flushHistoryRef.current();
    const canvasData = await canvas.getNotebookData();
    const overlay = overlayMapRef.current;
    const pages = mergeStoredPreviews(canvasData.pages).map((page) => {
      const overlayForPage = overlay.get(page.id);
      return overlayForPage ? { ...page, ...overlayForPage } : page;
    });
    rememberPagePreviews(pages);
    return { ...canvasData, pages };
  }, [mergeStoredPreviews, rememberPagePreviews]);

  const persistMerged = useCallback(async () => {
    if (!id || !canvasRef.current) return;
    const merged = await readMergedDocument();
    const result = await saveNoteBody(id, merged);
    if (!result.ok) {
      throw new Error('Note body storage did not complete successfully.');
    }
    await recordSuccessfulNoteSave(id);
  }, [id, readMergedDocument]);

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
  if (flushRef) flushRef.current = flushNow;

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
    (notebookData: SerializedNotebookData) => {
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
        void canvasRef.current.loadNotebookData(notebookData).then(() => {
          if (isMountedRef.current) setNativeContentReady(true);
        }).catch(handleCanvasLoadError);
      } else {
        pendingBodyRef.current = notebookData;
      }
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
        // Display the original immediately. PDFKit can take minutes to flatten
        // annotations on long documents. Only swap the background when ready.
        setPdfRenderUri(sourceUri);
        if (sourceUri) {
          void resolvePdfRenderUri(sourceUri).then(renderUri => {
            if (!cancelled && renderUri) setPdfRenderUri(renderUri);
          }).catch(error => {
            if (__DEV__) console.warn('[NoteScreen] PDF annotation preview failed', error);
          });
        }
        setMetadata(meta);
        if (body.kind === 'unreadable') {
          // A body file exists but cannot be read. Never fall back to an empty
          // notebook here: autosave would overwrite the file and destroy
          // whatever it still contains.
          setBodyLoadFailed(true);
          return;
        }
        applyNotebookData(body.kind === 'ok' ? body.data : createEmptyNotebookData());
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
            applyNotebookData(createEmptyNotebookData());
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

  /** Adds a page at the end: like the last one, or on the paper picked in the Add page sheet. */
  const addSheet = useCallback(async (paperType?: PagePaperType) => {
    const canvas = canvasRef.current;
    if (!canvas || !nativeContentReady || pageLock.current || isExporting) return;
    pageLock.current = true;
    try {
      await canvas.addPage({
        force: true, scroll: false,
        ...(paperType ? { paperType: paperTypeForNewPage(notePaper.paper, paperType) } : {}),
      });
      scheduleAutosave();
      setIsPageSidebarOpen(false);
      requestAnimationFrame(() => canvasRef.current?.scrollToPage(enginePagesRef.current.length - 1, true));
    } catch { Alert.alert(t.common.pleaseTryAgain); }
    finally { pageLock.current = false; }
  }, [isExporting, nativeContentReady, notePaper.paper, scheduleAutosave]);
  const pullSheet = useCallback(() => { void addSheet(); }, [addSheet]);

  const removePage = async (pageId: string) => {
    const canvas = canvasRef.current;
    if (!canvas || !nativeContentReady || pageLock.current || isExporting || !id || !metadata) return;
    pageLock.current = true;
    setChangingPages(true);
    try {
      if (!await flushNow()) throw Error('Save failed');
      await flushHistoryRef.current();
      const data = await canvas.getNotebookData();
      const index = data.pages.findIndex(p => p.id === pageId);
      if (index < 0 || data.pages.length < 2) return;
      const pages = data.pages.map(page => ({ ...page, ...overlayMapRef.current.get(page.id) }));
      const next = { ...data, pages: pages.filter((_, i) => i !== index) };
      // The page goes to Trash before the note is saved without it, so it is
      // never only in memory. Its ink is stored self-contained for restore.
      const entry = await trashedPageEntry(metadata, pages, index, PAGE_HEIGHT);
      await saveTrashedPage(entry);
      try {
        await canvas.loadNotebookData(next);
        if (!(await saveNoteBody(id, next)).ok) throw Error('Page deletion failed');
      } catch (error) {
        await removeTrashedPage(entry).catch(discardError =>
          console.warn('[NoteScreen] could not take the page back out of Trash', discardError));
        await canvas.loadNotebookData({ ...data, pages }).catch(handleCanvasLoadError);
        throw error;
      }
      setSelection(null);
      setIsPageSidebarOpen(false);
      const target = Math.min(index, next.pages.length - 1);
      requestAnimationFrame(() => canvasRef.current?.scrollToPage(target, false));
    } catch { Alert.alert(t.editor.statusError, t.common.pleaseTryAgain); }
    finally { pageLock.current = false; setChangingPages(false); }
  };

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
  }, [toolState]);

  const handleToolPress = useCallback(
    (tool: ToolDescriptor, alreadyActive: boolean, anchor: ToolbarButtonAnchor) => {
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
    (patch: { width?: number; color?: string; eraserMode?: string; tip?: HighlighterTip; evenWidth?: boolean }) => {
      setToolState((prev) => ({
        ...prev,
        width: patch.width ?? prev.width,
        color: patch.color ?? prev.color,
        eraserMode: patch.eraserMode ?? prev.eraserMode,
        ...(patch.tip ? { tip: patch.tip } : {}),
        ...(patch.evenWidth !== undefined ? { evenWidth: patch.evenWidth } : {}),
      }));
    },
    [setToolState],
  );

  const closeToolPopover = useCallback(() => setToolPopover(null), []);

  const handleUndo = useCallback(() => {
    history.undoHistory();
    scheduleAutosave();
  }, [scheduleAutosave, history.undoHistory]);
  const handleRedo = useCallback(() => {
    history.redoHistory();
    scheduleAutosave();
  }, [scheduleAutosave, history.redoHistory]);

  /** Two fingers undo and three redo, as in GoodNotes. Nothing happens when there is no step to take. */
  const handleMultiFingerDoubleTap = useCallback((fingers: 2 | 3) => {
    void history.stepIfPossible(fingers === 3 ? 'redo' : 'undo').then(stepped => {
      if (!stepped || !isMountedRef.current) return;
      void Haptics.selectionAsync();
      scheduleAutosave();
    });
  }, [scheduleAutosave, history.stepIfPossible]);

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

  const handleApplyPreset = useCallback((preset: PenPreset) => {
    applyToolSettings(preset.toolType, preset);
    setSelection(null);
    setToolPopover(null);
  }, [applyToolSettings]);
  const handlePencilSelectTool = useCallback((tool: SupportedTool) => {
    selectTool(tool);
    setSelection(null);
    setToolPopover(null);
  }, [selectTool]);
  // Called before the early returns below so the hook order never changes.
  const annotationsHidden = useAnnotationsHidden(id, !!metadata?.pdfUri);
  const search = useNoteSearch({ noteId: id, canvasRef, pages: enginePages, annotationsHidden, initialFind,
    readTextBoxes: () => enginePagesRef.current.map(page => overlayMapRef.current.get(page.id)?.textBoxes ?? page.textBoxes ?? []),
    currentPage: currentPageIndex, ready: !loading && !bodyLoadFailed && nativeContentReady, store,
    layout: searchLayout });
  // The open find bar sits under the header, so the floating toolbar docks below it.
  const [findBarHeight, setFindBarHeight] = useState(0);
  const avoidKeyboard = useCanvasKeyboardAvoidance(Boolean(selection?.editing) || search.find.open);
  const markPencilPane = usePencilActions({
    history: toolHistory,
    // Pencil double-tap and squeeze would edit hidden content.
    inert: annotationsHidden,
    current: { ...toolState, toolType: toolState.toolType as SupportedTool },
    selectTool: handlePencilSelectTool,
    applyPreset: handleApplyPreset,
    openColorPicker: (tool) => {
      handlePencilSelectTool(tool);
      const anchor = toolbarAnchorRef.current?.(tool);
      if (anchor) setToolPopover({ descriptor: TOOL_BY_TYPE[tool], anchor });
    },
    undo: handleUndo,
  });
  useEffect(() => () => { void stopVoiceRecordingFor(id).catch(reportVoiceFailure); }, [id]);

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
      const { pageIndex: pageIdx, x, y, width, height } = insertImagePosition(viewport, PAGE_WIDTH, PAGE_HEIGHT,
        pageCount, CONTENT_PADDING, w, h, currentPageIndex, confinementForDirection(pageDirection));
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
        width,
        height,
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
    [PAGE_HEIGHT, currentPageIndex, mutateOverlay, pageDirection],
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
      const needsTrailingBlankPage = !pull && pageIndex >= enginePages.length - 1;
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
    [enginePages.length, mutateOverlay, pull],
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
        // Horizontal paging shows only the current page; the copy must land on it.
        ...duplicateAssetPosition(element, pageIndex, PAGE_HEIGHT, assetArea(confinementForDirection(pageDirection),
          currentPageIndex, PAGE_WIDTH, PAGE_HEIGHT, enginePages.length)),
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
    [PAGE_HEIGHT, currentPageIndex, enginePages, mutateOverlay, pageDirection],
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

  const zoomLock = useZoomLock({ noteId: id, canvasRef, store, paneWidth, ready: nativeContentReady });

  const notePageSize = useNotePageSize({
    id, metadata, flush: flushNow, readDocument: readMergedDocument,
    apply: useCallback((next: NoteMetadata, data: SerializedNotebookData) => {
      // A new page height is a new document layout: remount the canvas and
      // load the saved pages into it at their page-local positions.
      canvasReadyRef.current = false;
      setSelection(null);
      setMetadata(next);
      applyNotebookData(data);
    }, [applyNotebookData]),
    isMounted,
  });

  const pendingExport = useRef<number[] | null>(null);
  const handleExport = useCallback(async (pageIndexes?: number[]) => {
    if (!id || !canvasRef.current || activeExport.current) return;
    const progress = new ExportProgress(pageIndexes?.length ?? enginePagesRef.current.length);
    activeExport.current = progress;
    setExportJob(progress);
    Keyboard.dismiss();
    try {
      await flushNow();
      if (progress.cancelled) return;
      await flushHistoryRef.current();
      progress.update({ stage: 'reading' });
      const canvasData = await canvasRef.current.getNotebookData();
      if (progress.cancelled) return;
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
      const filename = sanitizeComponent(metadata?.title ?? '', t.common.untitled);
      const result = await exportNotebookAsPdf({
        data: { ...canvasData, pages: mergedPages },
        pdfBackgroundUri: metadata?.pdfUri ?? null,
        ...notePaper.paper,
        filename,
        pageIndexes,
        progress,
      });
      if (!result.ok && !progress.cancelled) {
        Alert.alert(
          t.editor.exportFailedTitle,
          result.error ?? t.editor.exportFailedBody,
        );
      }
    } catch (error) {
      if (progress.cancelled) return;
      if (__DEV__) console.warn('[NoteScreen] export failed', error);
      Alert.alert(t.editor.exportFailedTitle, t.editor.exportFailedBody);
    } finally {
      if (activeExport.current === progress) {
        activeExport.current = null;
        if (isMountedRef.current) setExportJob(null);
      }
    }
  }, [
    flushNow,
    id,
    mergeStoredPreviews,
    metadata?.pdfUri,
    metadata?.title,
    notePaper.paper,
    rememberPagePreviews,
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
    const saved = await flushNow();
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
  }, [beforeLeave, flushNow, navigateHome]);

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
        if (activeExport.current) cancelExport();
        else void handleBack();
        return true;
      });
      return () => subscription.remove();
    }, [handleBack, cancelExport]),
  );

  const headerHeight = insets.top + EDITOR_HEADER_BAR_HEIGHT;
  const toolbarTopInset = headerHeight + (search.find.open ? findBarHeight : 0);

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
  }, [PAGE_HEIGHT, pagesForOverlay, selectTool, store, viewportWidth]);

  const documentImageLayersJSON = useMemo(() => {
    if (Platform.OS !== 'ios') return undefined;
    const interactive = ['select', 'text', 'insert'].includes(toolState.toolType);
    return JSON.stringify(documentVisualLayers(pagesForOverlay, PAGE_HEIGHT, selection, interactive, authored => {
      const displayColor = inkDisplayColor(authored, resolveInkDisplayAppearance(darkPaper ? 'dark' : 'light'));
      const color = processColor(displayColor);
      return typeof color === 'number' ? color >>> 0 : 0xff000000;
    }, currentPageIndex, PixelRatio.get()));
  }, [PAGE_HEIGHT, currentPageIndex, pagesForOverlay, selection, darkPaper, toolState.toolType]);

  const overlayTouchRects = useMemo(() => selectedOverlayTouchRects(pagesForOverlay, selection,
    {pageWidth: PAGE_WIDTH, pageHeight: PAGE_HEIGHT, contentPadding: CONTENT_PADDING,
      containerWidth: store.getSnapshot()?.containerWidth ?? viewportWidth}),
    [PAGE_HEIGHT, pagesForOverlay, selection, store, viewportWidth]);

  // Hiding annotations is view-only: nothing is saved, and selections or tool
  // popovers that would act on hidden content are dismissed (see below).
  useEffect(() => {
    if (!annotationsHidden) return;
    setSelection(null);
    setToolPopover(null);
  }, [annotationsHidden]);

  if (!id) {
    return (
      <View style={[styles.flex, { backgroundColor: theme.colors.background }]} />
    );
  }

  const noteOpen = !loading && !bodyLoadFailed;
  const header = (
    <EditorHeader
      noteId={id}
      isPdf={!!metadata?.pdfUri}
      paneWidth={paneWidth}
      title={metadata?.title}
      status={autosaveStatus}
      currentPage={currentPageIndex}
      pageCount={Math.max(1, enginePages.length)}
      isExporting={isExporting}
      isPageSidebarOpen={isPageSidebarOpen}
      onBack={() => void handleBack()}
      // Until the note is open only navigation works; nothing may queue up to appear later.
      onRename={() => { if (noteOpen) setAction({ kind: 'rename' }); }}
      onTogglePageSidebar={() => { if (noteOpen) setIsPageSidebarOpen((value) => !value); }}
      onExport={() => void handleExport()}
      onExportPages={() => { if (noteOpen) setAction({ kind: 'exportPages' }); }}
      onJumpToPage={handleJumpToPage}
      onScrubToPage={pageIndex => canvasRef.current?.scrollToPage(pageIndex, false)}
      onFind={() => { if (noteOpen) search.find.show(); }}
      findOpen={search.find.open}
      tabs={tabs}
      noteMenu={{
        lineSpacing: notePaper.lineSpacingControl,
        gridSpacing: notePaper.gridSpacingControl,
        pageSize: metadata && canChangePageSize(metadata.backgroundType) && pageSize.kind !== 'pdf' ? {
          value: pageSize.kind, busy: notePageSize.busy, onChange: value => void notePageSize.change(value),
        } : undefined,
        zoomLock: noteOpen ? {
          ratio: zoomLock.ratio, currentRatio: zoomLock.currentRatio, onToggle: zoomLock.toggle,
        } : undefined,
      }}
      onSplit={onSplit}
      closePane={Boolean(onClosed)}
    />
  );

  if (bodyLoadFailed) {
    return (
      <View style={[styles.flex, { backgroundColor: theme.colors.background }]}>
      {header}
      <View
        style={[
          styles.flex,
          styles.center,
          { padding: spacing.xl },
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
      </View>
    );
  }

  if (loading) {
    // The header (and its tabs) stays on screen while a note loads, so
    // switching tabs only replaces the page area.
    return (
      <View style={[styles.flex, { backgroundColor: theme.colors.background }]}>
        {header}
        <View style={[styles.flex, styles.center]}>
          <ActivityIndicator color={theme.colors.accent} />
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.flex, { backgroundColor: theme.colors.background }]} onTouchStart={markPencilPane}>
      {header}
      {search.findBar ? (
        <View onLayout={event => setFindBarHeight(event.nativeEvent.layout.height)}>{search.findBar}</View>
      ) : null}

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        enabled={avoidKeyboard}
        style={styles.canvasArea}
      >
        <InfiniteInkCanvas
          onPullPage={pull ? pullSheet : undefined}
          onMultiFingerDoubleTap={selection?.editing ? undefined : handleMultiFingerDoubleTap}
          fitPageToWidth
          windowPageBreaks
          pageDirection={pageDirection}
          doubleTapZoomEnabled={!zoomLock.locked}
          smoothingLevel={smoothing}
          annotationsHidden={annotationsHidden}
          displayAppearance={resolveInkDisplayAppearance(darkPaper ? 'dark' : 'light')}
          ref={canvasRef}
          style={styles.flex}
          initialPageCount={1}
          minScale={zoomLock.minScale}
          maxScale={zoomLock.maxScale}
          renderBackend={Platform.OS === "ios" ? "ganesh" : "cpu"}
          contentPadding={CONTENT_PADDING}
          blockedTouchRects={overlayTouchRects}
          documentImageLayersJSON={documentImageLayersJSON}
          key={PAGE_HEIGHT}
          pageWidth={PAGE_WIDTH}
          pageHeight={PAGE_HEIGHT}
          toolState={toolState}
          holdToShapeEnabled={holdToShape}
          backgroundType={notePaper.background}
          pageBackgroundType={notePaper.pageBackground}
          pdfBackgroundBaseUri={pdfRenderUri}
          fingerDrawingEnabled={fingerDrawingEnabled}
          onContentTap={hasSelectableImages && !fingerDrawingEnabled && !['select', 'text', 'insert'].includes(toolState.toolType)
            ? handleImageFingerTap : undefined}
          onReady={handleCanvasReady}
          onError={handleCanvasLoadError}
          onDrawingChange={handleDrawingChange}
          onStrokeEnd={tool => {
            // One eraser stroke, then back to the pen, highlighter, crayon or calligraphy pen in use before.
            if (returnToPen && tool === 'eraser') selectToolIfActive('eraser', eraserReturnTool(toolHistory.lastDrawingTool()));
          }}
          onExternalEdit={payload => history.handleHistoryDrawingChange({nativeEvent: {externalEdit: {payload}}})}
          onHistoryAction={historyAction => history.handleHistoryDrawingChange({nativeEvent: {historyAction}})}
          onCurrentPageChange={handleCurrentPageChange}
          onPagesChange={handlePagesChange}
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
          persistentOverlay={search.highlights}
          nativeSelectionToolbarHidden
          onSelectionChange={search.onSelectionChange}
        />
        {search.selectionBar}
        {annotationsHidden && <AnnotationsHiddenBanner noteId={id} />}
      </KeyboardAvoidingView>

      {/* Kept mounted (it remembers where it is docked) but inert while
          annotations are hidden, since every tool would edit hidden content. */}
      <View pointerEvents={annotationsHidden ? 'none' : 'box-none'} style={[StyleSheet.absoluteFill, annotationsHidden && styles.hidden]}
        accessibilityElementsHidden={annotationsHidden} importantForAccessibility={annotationsHidden ? 'no-hide-descendants' : 'auto'}>
      <EditorToolbar
        current={toolState}
        onApplyPreset={handleApplyPreset}
        historyEnabled={nativeContentReady}
        activeTool={toolState.toolType as ToolDescriptor['type']}
        toolColors={toolColors}
        topInset={toolbarTopInset}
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
        anchorRef={toolbarAnchorRef}
        toolPopover={toolPopover ? { toolType: toolPopover.descriptor.type, anchor: toolPopover.anchor } : null}
        onChangeToolSettings={handleChangeToolSettings}
        onCloseToolPopover={closeToolPopover}
      />
      </View>

      <PageSidebar
        visible={isPageSidebarOpen}
        pages={pagesForOverlay}
        paper={notePaper.paper}
        pdfUri={metadata?.pdfUri}
        pageWidth={PAGE_WIDTH}
        pageHeight={PAGE_HEIGHT}
        currentPage={currentPageIndex}
        topInset={headerHeight}
        bottomInset={insets.bottom}
        onClose={() => setIsPageSidebarOpen(false)}
        onJumpToPage={handleJumpToPage}
        onAdd={() => void addSheet()}
        onChooseAdd={() => setAction({ kind: 'addPage' })}
        onDelete={() => {
          const page = enginePages[currentPageIndex];
          if (!page) return;
          // Pages go to Trash like notes, so they follow the same "Confirm before moving to Trash" switch.
          if (!confirmTrash) {
            void removePage(page.id);
            return;
          }
          Alert.alert(t.pageTrash.deleteTitle(currentPageIndex + 1), t.pageTrash.deleteBody, [
            { text: t.common.cancel, style: 'cancel' },
            { text: t.common.delete, style: 'destructive', onPress: () => void removePage(page.id) },
          ]);
        }}
      />

      {exportJob && <ExportProgressPanel job={exportJob} cancel={cancelExport} />}
      {changingPages && <View style={[StyleSheet.absoluteFill, styles.center, { backgroundColor: "#0003", zIndex: 9999 }]}><ActivityIndicator /></View>}

      <AddPageSheet
        visible={action?.kind === 'addPage'}
        current={pagePaper(notePaper.paper, { paperType: enginePages[enginePages.length - 1]?.paperType })}
        lineSpacing={notePaper.paper.lineSpacing}
        onPick={type => void addSheet(type)}
        onClose={() => setAction(null)}
      />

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
        title={t.portable.exportPagesTitle}
        initialValue={String(currentPageIndex + 1)}
        placeholder="1, 3-5, 8"
        confirmLabel={t.portable.exportConfirm}
        validate={value => !!pageSelection(value, enginePages.length)}
        hint={t.portable.exportPagesHint(enginePages.length)}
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
  hidden: { opacity: 0 },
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
