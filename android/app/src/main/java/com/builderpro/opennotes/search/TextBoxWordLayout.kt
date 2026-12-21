package com.builderpro.opennotes.search

import android.graphics.Typeface
import android.text.Layout
import android.text.StaticLayout
import android.text.TextPaint
import kotlin.math.max
import kotlin.math.min

/**
 * Lays out text box content like the editor's Text view (sans-serif, line
 * height 1.25 x font size, 8 pt padding, scaled by the system font scale as
 * React Native does) and returns each word's box.
 */
internal object TextBoxWordLayout {
    private const val INSET = 8f

    /** Word boxes relative to the text box origin, in page points. */
    fun words(text: String, fontSize: Float, width: Float, fontScale: Float): List<WordBox> {
        if (text.isEmpty() || !(fontSize > 0f) || !width.isFinite()) return emptyList()
        val size = fontSize * fontScale
        val lineHeight = size * 1.25f
        val paint = TextPaint(TextPaint.ANTI_ALIAS_FLAG).apply {
            textSize = size
            typeface = Typeface.SANS_SERIF
        }
        val layoutWidth = max(1f, width - 2 * INSET).toInt()
        val layout = StaticLayout.Builder.obtain(text, 0, text.length, paint, layoutWidth)
            .setAlignment(Layout.Alignment.ALIGN_NORMAL)
            .setIncludePad(false)
            .build()
        val result = ArrayList<WordBox>()
        var index = 0
        while (index < text.length) {
            while (index < text.length && text[index].isWhitespace()) index++
            if (index >= text.length) break
            val start = index
            while (index < text.length && !text[index].isWhitespace()) index++
            val line = layout.getLineForOffset(start)
            // A word broken across lines is highlighted on its first line.
            val end = min(index, layout.getLineEnd(line))
            val startX = layout.getPrimaryHorizontal(start)
            val endX = if (end == layout.getLineEnd(line)) layout.getLineRight(line) else layout.getPrimaryHorizontal(end)
            // Right-to-left text runs from right to left.
            val left = min(startX, endX)
            val right = max(startX, endX)
            if (right > left) {
                result.add(WordBox(text.substring(start, index), INSET + left, INSET + line * lineHeight,
                    right - left, lineHeight))
            }
        }
        return result
    }
}
