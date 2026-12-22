import {useSharedValue} from 'react-native-reanimated';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  GestureResponderEvent,
  Keyboard,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import type {
  InfiniteInkViewportTransform,
  InkTextBox,
  InsertedElement,
  NotebookPage,
} from '@mathnotes/mobile-ink';
import { TextBoxOverlay } from './TextBoxOverlay';
import { ImageInsertOverlay } from './ImageInsertOverlay';
import type { ViewportTransformStore } from '../../hooks/useViewportTransform';
import { contentToPageCoord } from '../../hooks/useViewportTransform';
import type { SupportedTool } from '../../utils/toolPalette';

import { assetInNotebook, patchForOwner } from '../../utils/continuousAssets';

const PAGE_GAP = 0;

export interface OverlaySelection {
  type: 'text' | 'image';
  pageIndex: number;
  id: string;
  editing?: boolean;
}

export interface OverlayLayerProps {
  nativeImages?: boolean;
  store: ViewportTransformStore;
  pages: NotebookPage[];
  pageWidth: number;
  pageHeight: number;
  activeTool: SupportedTool;
  activeColor: string;
  selection: OverlaySelection | null;
  onSelectionChange: (next: OverlaySelection | null) => void;
  onCreateTextBox: (pageIndex: number, box: InkTextBox) => Promise<boolean>;
  onUpdateTextBox: (pageIndex: number, boxId: string, patch: Partial<InkTextBox>) => void;
  onRemoveTextBox: (pageIndex: number, boxId: string) => void;
  onUpdateInsertedElement: (
    pageIndex: number,
    elementId: string,
    patch: Partial<InsertedElement>,
  ) => void;
  onDuplicateInsertedElement: (pageIndex: number, elementId: string) => void;
  onRemoveInsertedElement: (pageIndex: number, elementId: string) => void;
  onCreateTextBoxId: () => string;
}

export function OverlayLayer({
  nativeImages = false,
  store,
  pages,
  pageWidth,
  pageHeight,
  activeTool,
  activeColor,
  selection,
  onSelectionChange,
  onCreateTextBox,
  onUpdateTextBox,
  onRemoveTextBox,
  onUpdateInsertedElement,
  onDuplicateInsertedElement,
  onRemoveInsertedElement,
  onCreateTextBoxId,
}: OverlayLayerProps) {
  const imageLayerBounds = useMemo(() => {
    let min = 0;
    let max = 0;
    for (const page of pages) {
      for (const element of page.insertedElements ?? []) {
        min = Math.min(min, element.zIndex ?? 0);
        max = Math.max(max, element.zIndex ?? 0);
      }
    }
    return { min, max };
  }, [pages]);
  const transformRef = useRef<InfiniteInkViewportTransform | null>(store.getSnapshot());
  const [hasTransform, setHasTransform] = useState(() => transformRef.current !== null);

  const gestureScale = useSharedValue(store.getSnapshot()?.scale ?? 1);
  useEffect(() => {
    const unsub = store.subscribe(() => {
      const next = store.getSnapshot();
      if (!next) return;
      transformRef.current = next;
      gestureScale.value = next.scale;
      setHasTransform(true);
    });
    return unsub;
  }, [store]);

  const handleTextToolTap = useCallback(
    async (event: GestureResponderEvent) => {
      if (activeTool !== 'text') return;
      const { locationX, locationY } = event.nativeEvent;
      // Native touch coordinates are already local to the transformed page
      // content, inside the canvas padding. Do not invert the viewport again.
      const coord = contentToPageCoord(
        locationX,
        locationY,
        pageWidth,
        pageHeight,
        PAGE_GAP,
        pages.length,
      );
      if (!coord) return;
      const id = onCreateTextBoxId();
      const box: InkTextBox = {
        id,
        x: Math.max(0, coord.x - 6),
        y: Math.max(0, coord.y - 12),
        width: 240,
        // Give a new note enough room for several lines before its internal
        // editor needs to scroll.
        height: 120,
        content: '',
        color: activeColor,
        fontSize: 18,
        isEditing: true,
      };
      if (await onCreateTextBox(coord.pageIndex, box))
        onSelectionChange({ type: 'text', pageIndex: coord.pageIndex, id, editing: true });
    },
    [
      activeColor,
      activeTool,
      onCreateTextBox,
      onCreateTextBoxId,
      onSelectionChange,
      pageHeight,
      pageWidth,
      pages.length,
    ],
  );

  // Two and three finger taps are undo and redo; the overlay must not also
  // add a text box or drop the selection for them.
  const severalFingers = useRef(false);
  const trackFingers = useCallback((event: GestureResponderEvent) => {
    severalFingers.current = event.nativeEvent.touches.length > 1;
  }, []);

  const handleBlankTap = useCallback(
    (event: GestureResponderEvent) => {
      if (severalFingers.current) return;
      if (selection) {
        Keyboard.dismiss();
        onSelectionChange(null);
        return;
      }
      if (activeTool === 'text') {
        void handleTextToolTap(event);
      }
    },
    [activeTool, handleTextToolTap, onSelectionChange, selection],
  );

  if (!hasTransform) {
    return null;
  }

  const captureTaps = activeTool === 'text' || selection !== null;

  return (
    <View
      pointerEvents="box-none"
      style={StyleSheet.absoluteFill}
    >
      {captureTaps ? (
        <Pressable
          onTouchStart={trackFingers}
          onPress={handleBlankTap}
          style={[StyleSheet.absoluteFill, { zIndex: imageLayerBounds.min - 1 }]}
        />
      ) : null}

      {pages.map((page, pageIndex) => {
        const textBoxes = page.textBoxes ?? [];
        const elements = [...(page.insertedElements ?? [])].sort(
          (a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0),
        );
        return (
          <React.Fragment key={page.id}>
            {elements.map((el) => {
              const canRenderElement =
                el.type === 'image' ||
                typeof el.sourceUri === 'string' ||
                typeof el.renderedImageUri === 'string';
              const isSelected =
                selection?.type === 'image' &&
                selection.pageIndex === pageIndex &&
                selection.id === el.id;
              return canRenderElement ? (
                <ImageInsertOverlay
                  key={el.id}
                  renderImage={!nativeImages || isSelected}
                  element={assetInNotebook(el, pageIndex, pageHeight)}
                  pageScale={transformRef.current?.scale ?? 1}
                  gestureScale={gestureScale}
                  screenLeft={0}
                  screenTop={0}
                  pageWidth={pageWidth}
                  pageHeight={pageHeight * pages.length}
                  isSelected={isSelected}
                  onSelect={() =>
                    onSelectionChange({ type: 'image', pageIndex, id: el.id })
                  }
                  onUpdate={(patch) => onUpdateInsertedElement(pageIndex, el.id, patchForOwner(patch, pageIndex, pageHeight))}
                  onUpdateCrop={(cropRect, width, height, x, y) =>
                    onUpdateInsertedElement(pageIndex, el.id, {
                      cropRect,
                      width,
                      height,
                      x,
                      y: y === undefined ? undefined : y - pageIndex * pageHeight,
                    })
                  }
                  onDuplicate={() => onDuplicateInsertedElement(pageIndex, el.id)}
                  onBringToFront={() => {
                    const nextZIndex =
                      imageLayerBounds.max + 1;
                    onUpdateInsertedElement(pageIndex, el.id, { zIndex: nextZIndex });
                  }}
                  onSendToBack={() => {
                    const nextZIndex =
                      imageLayerBounds.min - 1;
                    onUpdateInsertedElement(pageIndex, el.id, { zIndex: nextZIndex });
                  }}
                  onRemove={() => {
                    onRemoveInsertedElement(pageIndex, el.id);
                    onSelectionChange(null);
                  }}
                />
              ) : null;
            })}
            {textBoxes.map((tb) => {
              const isSelected =
                selection?.type === 'text' &&
                selection.pageIndex === pageIndex &&
                selection.id === tb.id;
              return (
                <TextBoxOverlay
                  key={tb.id}
                  renderText={!nativeImages || isSelected}
                  textBox={assetInNotebook(tb, pageIndex, pageHeight)}
                  pageScale={transformRef.current?.scale ?? 1}
                  gestureScale={gestureScale}
                  screenLeft={0}
                  screenTop={0}
                  pageWidth={pageWidth}
                  pageHeight={pageHeight * pages.length}
                  isEditing={Boolean(isSelected && selection?.editing)}
                  isSelected={isSelected}
                  onSelect={() =>
                    onSelectionChange({ type: 'text', pageIndex, id: tb.id })
                  }
                  onStartEdit={() =>
                    onSelectionChange({
                      type: 'text',
                      pageIndex,
                      id: tb.id,
                      editing: true,
                    })
                  }
                  onCommit={(patch) => {
                    onUpdateTextBox(pageIndex, tb.id, patchForOwner(patch, pageIndex, pageHeight));
                    if (patch.isEditing === false) {
                      onSelectionChange({ type: 'text', pageIndex, id: tb.id });
                    }
                  }}
                  onRemove={() => {
                    onRemoveTextBox(pageIndex, tb.id);
                    onSelectionChange(null);
                  }}
                />
              );
            })}
          </React.Fragment>
        );
      })}
    </View>
  );
}
