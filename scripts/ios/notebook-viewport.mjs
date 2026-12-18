// Both apps use the pinned Mobile Ink source through Metro's react-native entry.
// Fit-to-width layout and pull-to-add-page are engine props since 0.3.16.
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
// Match thumbnail and export behavior after adding a blank sheet to a PDF.
// The native PDF renderer clamps an out-of-range request to its last page.
patch('infinite-ink-canvas/PageStack.tsx', [
  ['const pdfBackgroundUri = backgroundType === "pdf" && pdfBackgroundBaseUri',
   `const blankSheet = backgroundType === "pdf" && page.pageType !== "pdf" && !page.pdfPageNumber;
        const pdfBackgroundUri = !blankSheet && backgroundType === "pdf" && pdfBackgroundBaseUri`],
  ["{backgroundType !== 'plain' && (", "{!blankSheet && backgroundType !== 'plain' && ("],
]);
