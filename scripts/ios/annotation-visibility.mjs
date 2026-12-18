// Adds `annotationsHidden` to Mobile Ink's ContinuousDocumentCanvas.
//
// The PDF page is drawn by PageBackgrounds (MobileInkBackgroundView), a
// separate native view underneath the transparent Metal ink view, which on
// iOS also draws inserted images and text boxes. Hiding only the ink view and
// the host overlay therefore reveals the untouched PDF page. Input is blocked
// at the document container (pointerEvents="none"; the viewport's pan and
// zoom gestures live on an ancestor and keep working), and every remaining
// editing path - finger drawing, content taps, pull-to-add-page, Pencil
// double-tap, overlay touch exclusion - is disabled while hidden. Nothing
// about the document data changes, so autosave and export are unaffected.
import fs from 'node:fs';

const MARKER = 'annotationsHidden?: boolean;';
const root = 'node_modules/@mathnotes/mobile-ink/';

function patch(file, changes) {
  const path = root + file;
  let source = fs.readFileSync(path, 'utf8');
  if (source.includes(MARKER)) return;
  for (const [before, after, all] of changes) {
    if (!source.includes(before)) throw Error(`Review the annotation visibility patch for ${file}: missing ${JSON.stringify(before)}`);
    source = all ? source.split(before).join(after) : source.replace(before, after);
  }
  fs.writeFileSync(path, source);
}

const propType = [
  '  documentImageLayersJSON?: string;\n',
  `  documentImageLayersJSON?: string;
  /** Hide ink, images and text over the page background and ignore all editing input. */
  ${MARKER}
`,
];

patch('src/infinite-ink-canvas/ContinuousDocumentCanvas.tsx', [
  propType,
  ['<ZoomableInkViewport onPullPage={props.onPullPage}', '<ZoomableInkViewport onPullPage={props.annotationsHidden ? undefined : props.onPullPage}'],
  ['fingerDrawingEnabled={props.fingerDrawingEnabled} enableMomentumScroll',
    'fingerDrawingEnabled={props.fingerDrawingEnabled && !props.annotationsHidden} enableMomentumScroll'],
  ['onContentTap={props.fingerDrawingEnabled ? undefined : props.onContentTap}',
    'onContentTap={props.fingerDrawingEnabled || props.annotationsHidden ? undefined : props.onContentTap}'],
  ['blockedTouchRects={blockedTouchRects} singleFingerPanBlocked={selectionRects.length > 0}',
    'blockedTouchRects={props.annotationsHidden ? undefined : blockedTouchRects} singleFingerPanBlocked={!props.annotationsHidden && selectionRects.length > 0}'],
  ['<View testID="continuous-document-input" pointerEvents={inputReady &&',
    '<View testID="continuous-document-input" pointerEvents={!props.annotationsHidden && inputReady &&'],
  [`<View testID="continuous-document-overlay" pointerEvents={overlayInteractive ? 'box-none' : 'none'}
            style={[StyleSheet.absoluteFillObject, { zIndex: overlayInteractive ? 2 : 0 }]}>`,
    `<View testID="continuous-document-overlay" pointerEvents={overlayInteractive && !props.annotationsHidden ? 'box-none' : 'none'}
            style={[StyleSheet.absoluteFillObject, { zIndex: overlayInteractive ? 2 : 0 }, props.annotationsHidden && { opacity: 0 }]}>`],
  ['style={{ ...StyleSheet.absoluteFillObject, zIndex: 1 }} continuousDocument backgroundType="pdf"',
    'style={{ ...StyleSheet.absoluteFillObject, zIndex: 1, opacity: props.annotationsHidden ? 0 : 1 }} continuousDocument backgroundType="pdf"'],
  ["drawingPolicy={props.fingerDrawingEnabled ? 'anyinput' : 'pencilonly'}",
    "drawingPolicy={props.fingerDrawingEnabled && !props.annotationsHidden ? 'anyinput' : 'pencilonly'}"],
  ['onPencilDoubleTap={event => callbacks.current.onPencilDoubleTap?.(event)}',
    'onPencilDoubleTap={event => { if (!props.annotationsHidden) callbacks.current.onPencilDoubleTap?.(event); }}'],
]);

for (const flavor of ['module', 'commonjs']) {
  patch(`lib/typescript/${flavor}/infinite-ink-canvas/ContinuousDocumentCanvas.d.ts`, [
    ['    documentImageLayersJSON?: string;\n', `    documentImageLayersJSON?: string;
    /** Hide ink, images and text over the page background and ignore all editing input. */
    ${MARKER}
`, true],
  ]);
}
