// The handwriting engine tessellates for GPU rendering. Preserve vector ink,
// but avoid asking Quartz to serialize hundreds of near-collinear vertices
// per pen stroke. Work in native ink pixels, never in source PDF coordinates.
struct PdfOutline {
    CGMutablePathRef result = CGPathCreateMutable();
    std::vector<CGPoint> points;

    void emit(size_t first, size_t last) {
        const auto a = points[first], b = points[last];
        const double dx = b.x - a.x, dy = b.y - a.y;
        const double length2 = dx * dx + dy * dy;
        double maxError = 0.16 * 0.16;
        size_t split = first;
        for (size_t i = first + 1; i < last; ++i) {
            const double x = points[i].x - a.x, y = points[i].y - a.y;
            const double t = length2 ? std::clamp((x*dx + y*dy) / length2, 0.0, 1.0) : 0;
            const double ex = x - t*dx, ey = y - t*dy;
            const double error = ex*ex + ey*ey;
            if (error > maxError) { maxError = error; split = i; }
        }
        if (split == first) {
            CGPathAddLineToPoint(result, nullptr, b.x, b.y);
        } else {
            emit(first, split);
            emit(split, last);
        }
    }

    void flush() {
        if (points.size() > 1) emit(0, points.size() - 1);
        points.clear();
    }

    static void visit(void* context, const CGPathElement* element) {
        auto& self = *static_cast<PdfOutline*>(context);
        const CGPoint* p = element->points;
        if (element->type == kCGPathElementAddLineToPoint) {
            if (self.points.empty()) self.points.push_back(CGPathGetCurrentPoint(self.result));
            self.points.push_back(p[0]);
            // Bound recursion and worst-case work for very long strokes.
            if (self.points.size() == 128) self.flush();
            return;
        }
        self.flush();
        switch (element->type) {
            case kCGPathElementMoveToPoint:
                CGPathMoveToPoint(self.result, nullptr, p[0].x, p[0].y);
                break;
            case kCGPathElementAddQuadCurveToPoint:
                CGPathAddQuadCurveToPoint(self.result, nullptr, p[0].x, p[0].y, p[1].x, p[1].y);
                break;
            case kCGPathElementAddCurveToPoint:
                CGPathAddCurveToPoint(self.result, nullptr, p[0].x, p[0].y, p[1].x, p[1].y, p[2].x, p[2].y);
                break;
            case kCGPathElementCloseSubpath: CGPathCloseSubpath(self.result); break;
            case kCGPathElementAddLineToPoint: break;
        }
    }

    static CGPathRef compact(CGPathRef path) {
        PdfOutline outline;
        CGPathApply(path, &outline, visit);
        outline.flush();
        return outline.result;
    }
};
