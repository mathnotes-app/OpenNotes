import fs from 'node:fs';
import { createHash } from 'node:crypto';

// Mobile Ink 0.3.15 runs the same expensive SkPathOp in preflight and again
// during drawing. Prepare one vector clip per stroke, using Quartz on iOS 16+.
const file = 'node_modules/@mathnotes/mobile-ink/ios/MobileInkModule/MobileInkPdfInk.mm';
let source = fs.readFileSync(file, 'utf8');
if (source.includes('bool prepareClip(const Stroke& stroke)')) process.exit(0);
if (createHash('sha256').update(source).digest('hex') !== '88d79941e64c7324120ae7900d663af7b4fbc6c16874396f44471d5eb39298e0') {
  throw new Error('Recheck the PDF eraser patch after updating Mobile Ink');
}

source = source.replace(/    bool supports\(const Stroke& stroke\) const \{[\s\S]*?private:/, `    ~QuartzInkCanvas() override { CGPathRelease(eraserClip_); }

    bool prepareClip(const Stroke& stroke) {
        CGPathRelease(eraserClip_);
        eraserClip_ = nullptr;
        if (stroke.erasedBy.empty()) return true;
        stroke.ensureEraserCacheValid();
        const auto& mask = stroke.cachedEraserPath;
        if (mask.isEmpty()) return true;
        if (@available(iOS 16.0, macOS 13.0, *)) {
            CGPathRef page = quartzPath(SkPath::Rect(page_));
            CGPathRef path = quartzPath(mask);
            eraserClip_ = CGPathCreateCopyBySubtractingPath(page, path, false);
            CGPathRelease(path);
            CGPathRelease(page);
            if (eraserClip_) return true;
        }
        SkPath clip;
        if (!Op(SkPath::Rect(page_), mask, kDifference_SkPathOp, &clip)) return false;
        eraserClip_ = quartzPath(clip);
        return true;
    }

private:
    CGPathRef eraserClip_ = nullptr;`);
source = source.replace('        SkPath region = path;', `        if (op == SkClipOp::kDifference && eraserClip_) {
            CGContextAddPath(context_, eraserClip_);
            CGContextEOClip(context_);
            return;
        }
        SkPath region = path;`);
// If neither backend can form a clip, rasterize just that stroke in place
// using the existing textured-stroke fallback. Keep the underlying PDF intact.
source = source.replace(') ||\n            !canvas.supports(stroke)) {', ')) {')
  .replace('if (strokes[n].toolType != "crayon") {',
    'if (strokes[n].toolType != "crayon" && canvas.prepareClip(strokes[n])) {');
fs.writeFileSync(file, source);
