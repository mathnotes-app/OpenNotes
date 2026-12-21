import { useCallback } from 'react';
import type { ContinuousDocumentCanvasRef, InkTextBox, NativeSelectionImage, NativeSelectionImageOptions } from '@mathnotes/mobile-ink';
import { placeWords, textBoxWordsToPage, wordsToText, type Rect } from '../search/pageGeometry';
import type { PageSelection } from '../search/screenGeometry';
import { copyImageToClipboard, copyTextToClipboard, layoutTextBoxes, recognizeImage } from '../search/searchNative';
import { COPY_IMAGE_OPTIONS, recognitionImageOptions } from '../search/selectionImageOptions';

export type SelectionCopyOutcome = 'copied' | 'empty' | 'noText';

function intersects(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

/** Copies a lasso selection to the system clipboard, as an image or as text. */
export function useSelectionCopy(options: {
  canvasRef: React.RefObject<ContinuousDocumentCanvasRef | null>;
  /** Text boxes of every page, in page order. */
  readTextBoxes: () => InkTextBox[][];
  pageHeight: number;
}) {
  const { canvasRef, readTextBoxes, pageHeight } = options;

  const selectionImage = useCallback(async (imageOptions: NativeSelectionImageOptions): Promise<NativeSelectionImage | null> => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    return canvas.getSelectionImage(imageOptions);
  }, [canvasRef]);

  /** Copies the strokes for pasting in OpenNotes and a PNG for other apps. */
  const copyAsImage = useCallback(async (): Promise<SelectionCopyOutcome> => {
    const image = await selectionImage(COPY_IMAGE_OPTIONS);
    if (!image) return 'empty';
    await copyImageToClipboard(image.uri);
    canvasRef.current?.copySelection();
    return 'copied';
  }, [canvasRef, selectionImage]);

  /** Recognizes the selected ink and the text boxes it covers as plain text. */
  const copyAsText = useCallback(async (selection: PageSelection): Promise<SelectionCopyOutcome> => {
    const image = await selectionImage(recognitionImageOptions(selection.bounds.height));
    if (!image) return 'empty';
    // Recognized boxes are normalized to the image, which covers `image` in document points.
    const ink = placeWords(await recognizeImage(image.uri), image);
    // Text boxes in document points, keeping those the selection covers. The
    // image has a wide margin, so the selection's own bounds decide.
    const selected = { ...selection.bounds, y: selection.pageIndex * pageHeight + selection.bounds.y };
    const boxes = readTextBoxes().flatMap((pageBoxes, pageIndex) => pageBoxes
      .map(box => ({ ...box, y: pageIndex * pageHeight + box.y }))
      .filter(box => intersects(selected, { x: box.x, y: box.y, width: box.width, height: box.height ?? 100 })));
    const typed = (await layoutTextBoxes(boxes)).flatMap(({ box, words }) => textBoxWordsToPage(words, box));
    const text = wordsToText([...ink, ...typed]);
    if (!text) return 'noText';
    await copyTextToClipboard(text);
    return 'copied';
  }, [pageHeight, readTextBoxes, selectionImage]);

  return { copyAsImage, copyAsText };
}
