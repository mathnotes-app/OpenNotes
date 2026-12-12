#include "DrawingSerialization.h"
#include <CoreGraphics/CoreGraphics.h>
#include <cassert>
#include <chrono>
#include <cmath>
#include <cstdio>

extern "C" bool mobileInkDrawPdfInk(const uint8_t*, int32_t, CGContextRef, int32_t, int32_t, float);

int main() {
    nativedrawing::Stroke pen;
    pen.toolType = "pen";
    pen.paint.setColor(SK_ColorBLACK);
    pen.paint.setStrokeWidth(12);
    pen.paint.setStyle(SkPaint::kStroke_Style);
    for (int x = 20; x <= 300; x += 5) {
        nativedrawing::Point point{};
        point.x = x;
        point.y = 100;
        point.pressure = 1;
        point.altitude = 1.57;
        point.calculatedWidth = 12;
        point.timestamp = x;
        pen.points.push_back(point);
    }
    auto erased = pen;
    for (int i = 0; i < 300; ++i) {
        erased.erasedBy.push_back({160.f + 25.f * sinf(i * .27f), 100.f + 20.f * cosf(i * .39f), 28.f});
    }
    auto later = pen;
    for (auto& point : later.points) point.y += 16;
    const auto bytes = nativedrawing::DrawingSerialization().serialize({erased, later});
    auto color = CGColorSpaceCreateDeviceGray();
    auto context = CGBitmapContextCreate(nullptr, 320, 200, 8, 320, color, kCGImageAlphaNone);
    assert(context);
    CGContextSetGrayFillColor(context, 1, 1);
    CGContextFillRect(context, CGRectMake(0, 0, 320, 200));
    const auto start = std::chrono::steady_clock::now();
    assert(mobileInkDrawPdfInk(bytes.data(), bytes.size(), context, 320, 200, 2));
    auto pixels = static_cast<uint8_t*>(CGBitmapContextGetData(context));
    assert(pixels[100 * 320 + 60] < 40);
    assert(pixels[100 * 320 + 160] > 245);
    assert(pixels[84 * 320 + 160] < 40);
    printf("Overlapping erasures preserve later ink (%.3fs)\n",
           std::chrono::duration<double>(std::chrono::steady_clock::now() - start).count());
    CGContextRelease(context);
    CGColorSpaceRelease(color);
}
