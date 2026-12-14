// Both apps use the pinned Mobile Ink source through Metro's react-native entry.
import fs from 'node:fs';
function patch(name, changes) {
  const file = 'node_modules/@mathnotes/mobile-ink/src/' + name;
  let source = fs.readFileSync(file, 'utf8');
  if (source.startsWith('// Notebook viewport v1')) return;
  for (const [before, after] of changes) {
    if (!source.includes(before)) throw Error('Review viewport integration in ' + name);
    source = source.replace(before, after);
  }
  fs.writeFileSync(file, '// Notebook viewport v1\n' + source);
}
patch('ZoomableInkViewport.tsx', [
  ['if (isOrientationChange) {', `const fit = width > contentWidth && contentWidth > 0 && isLandscape
        ? Math.min(maxScale, width / contentWidth) : startingScale;
      if ((!prevWidth && fit !== startingScale) || isOrientationChange) {`],
  ['translateY.value = 0;\n        savedTranslateX.value = 0;\n        savedTranslateY.value = 0;\n        scale.value = 1;\n        savedScale.value = 1;', `const oldTop = (contentPadding - prevHeight / 2) * (1 - scale.value);
        const nextTop = (contentPadding - height / 2) * (1 - fit);
        translateY.value = nextTop + (prevHeight ? (translateY.value - oldTop) * fit / scale.value : 0);
        savedTranslateX.value = 0;
        savedTranslateY.value = translateY.value;
        scale.value = fit;
        savedScale.value = fit;`],
  ['}, [containerWidth, containerHeight, translateX', '}, [startingScale, contentWidth, contentPadding, maxScale, isLandscape, containerWidth, containerHeight, translateX'],
  ['const composedGesture = useZoomableViewportGestures({', `const composedGesture = useZoomableViewportGestures({
      onPullPage: props.onPullPage,`],
]);
patch('zoomable-ink-viewport/useZoomableViewportGestures.ts', [
  ['  runOnJS,','  runOnJS,\n  useSharedValue,'],
  ['  enabled: boolean;', '  onPullPage?: () => void;\n  enabled: boolean;'],
  ['useZoomableViewportGestures = ({','useZoomableViewportGestures = ({\n  onPullPage,'],
  ['  const panGesture = useMemo', '  const pull = useSharedValue(0);\n  const panGesture = useMemo'],
  ['lastPanTranslationY.value = 0;', 'lastPanTranslationY.value = 0;\n        pull.value = 0;'],
  ['        if (yWasInBounds) {', `        // Count only deliberate drag beyond the lower bound. Momentum,
        // a pinch and an ordinary scroll to the last line must never append.
        pull.value = onPullPage && !isPinchActive.value && dy < 0 && newTranslateY < bounds.minY
          ? pull.value + Math.min(-dy, bounds.minY - newTranslateY) : 0;
        if (yWasInBounds) {`],
  ['        if (enableMomentumScroll && !isPinchActive.value) {', `        if (onPullPage && pull.value >= 72 && !isPinchActive.value) {
          runOnJS(onPullPage)();
          pull.value = 0;
        }
        if (enableMomentumScroll && !isPinchActive.value) {`],
  ['    enableMomentumScroll,\n    enabled,','    onPullPage,\n    enableMomentumScroll,\n    enabled,'],
]);
patch('infinite-ink-canvas/ContinuousDocumentCanvas.tsx', [
  ['<ZoomableInkViewport ref={viewport}', '<ZoomableInkViewport onPullPage={props.onPullPage} ref={viewport}'],
  ['appendAfterStroke.current = drawingPage.current', 'appendAfterStroke.current = !callbacks.current.onPullPage && drawingPage.current'],
  ['viewport.current?.setTransform({ scale: 1, translateX: 0, translateY: -(bounded * pageHeight + contentPadding), animated });', `const scale = viewport.current?.getTransform().scale ?? 1;
    viewport.current?.setTransform({ scale, translateX: 0, translateY: (contentPadding - (viewport.current?.getTransform().containerHeight ?? 0) / 2) * (1 - scale) - bounded * pageHeight * scale, animated });`],
]);
// Match thumbnail and export behavior after adding a blank sheet to a PDF.
// The native PDF renderer clamps an out-of-range request to its last page.
patch('infinite-ink-canvas/PageStack.tsx', [
  ['const pdfBackgroundUri = backgroundType === "pdf" && pdfBackgroundBaseUri',
   `const blankSheet = backgroundType === "pdf" && page.pageType !== "pdf" && !page.pdfPageNumber;
        const pdfBackgroundUri = !blankSheet && backgroundType === "pdf" && pdfBackgroundBaseUri`],
  ["{backgroundType !== 'plain' && (", "{!blankSheet && backgroundType !== 'plain' && ("],
]);
