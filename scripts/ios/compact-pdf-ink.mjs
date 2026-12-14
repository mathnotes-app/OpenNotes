import fs from 'node:fs';
const file = 'node_modules/@mathnotes/mobile-ink/ios/MobileInkModule/MobileInkPdfInk.mm';
let source = fs.readFileSync(file, 'utf8');
const outline = fs.readFileSync(new URL('./pdf-outline.inc', import.meta.url), 'utf8');
if (!source.includes('struct PdfOutline {')) {
  for (const [before, after] of [
    ['class QuartzInkCanvas final', outline + '\nclass QuartzInkCanvas final'],
    ['if (eraserClip_) return true;', `if (eraserClip_) {
                CGPathRef flat = CGPathCreateCopyByFlattening(eraserClip_, 0.07);
                if (flat) {
                    CGPathRelease(eraserClip_);
                    eraserClip_ = PdfOutline::compact(flat);
                    CGPathRelease(flat);
                }
                return true;
            }`],
    ['CGContextAddPath(context_, shape);', `if (paint.getStyle() == SkPaint::kFill_Style && path.countPoints() > 48) {
            CGPathRef compact = PdfOutline::compact(shape);
            CGPathRelease(shape);
            shape = compact;
        }
        CGContextAddPath(context_, shape);`],
  ]) {
    if (!source.includes(before)) throw Error('Review Mobile Ink PDF geometry patch');
    source = source.replace(before, after);
  }
  fs.writeFileSync(file, source);
}
