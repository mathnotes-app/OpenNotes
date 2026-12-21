package com.builderpro.opennotes.search

import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import android.graphics.Bitmap
import android.graphics.Rect
import android.graphics.RectF
import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/** A recognized word in the source bitmap's pixel coordinates. */
internal data class PixelWord(val text: String, val box: RectF)

/**
 * PP-OCRv5 text line recognition (CTC). Reads one detected line and splits it
 * into words with boxes taken from the time steps that emitted each word.
 */
internal class TextLineRecognizer(
    private val env: OrtEnvironment,
    private val session: OrtSession,
    private val dictionary: List<String>,
) {
    companion object {
        private const val INPUT_HEIGHT = 48
        private const val MAX_INPUT_WIDTH = 3200
        private const val MIN_CONFIDENCE = 0.5f
        private const val INK_LUMINANCE = 200
        // Rows with at least this share of the densest row's ink form the
        // line's core band; descenders and stray marks outside it would
        // shrink the letters the model sees.
        private const val CORE_ROW_SHARE = 0.1f
        private const val CORE_MARGIN = 0.15f
        // Dictionary entries replaced because they are pictographs (flags):
        // never useful in notes, so they are dropped.
        private val IGNORED = setOf("\uFFFD", "\uF8FF")
    }

    fun recognize(bitmap: Bitmap, line: RectF): List<PixelWord> {
        val crop = coreBand(bitmap, Rect(line.left.toInt(), line.top.toInt(),
            ceil(line.right).toInt(), ceil(line.bottom).toInt())) ?: return emptyList()
        val inputWidth = min(MAX_INPUT_WIDTH, max(16, ceil(INPUT_HEIGHT * crop.width().toFloat() / crop.height()).toInt()))
        val region = Bitmap.createBitmap(bitmap, crop.left, crop.top, crop.width(), crop.height())
        val scaled = Bitmap.createScaledBitmap(region, inputWidth, INPUT_HEIGHT, true)
        val pixels = IntArray(inputWidth * INPUT_HEIGHT)
        scaled.getPixels(pixels, 0, inputWidth, 0, 0, inputWidth, INPUT_HEIGHT)
        if (scaled !== region) scaled.recycle()
        if (region !== bitmap) region.recycle()

        val output = runOnPixels(env, session, pixels, inputWidth, INPUT_HEIGHT) { _, value -> value / 127.5f - 1f }
        if (output.shape.size != 3) throw IllegalStateException("Unexpected recognition output rank ${output.shape.size}")
        val steps = output.shape[1].toInt()
        val classes = output.shape[2].toInt()
        val scores = output.values
        if (steps <= 0 || classes != dictionary.size + 2) {
            throw IllegalStateException("Recognition model has $classes classes for a ${dictionary.size} character dictionary")
        }
        return decode(steps, classes, scores, crop, crop.width().toFloat() / steps)
    }

    /** Crops to the line's ink, keeping the core band of rows. */
    private fun coreBand(bitmap: Bitmap, box: Rect): Rect? {
        if (!box.intersect(0, 0, bitmap.width, bitmap.height) || box.width() < 2 || box.height() < 2) return null
        val pixels = IntArray(box.width() * box.height())
        bitmap.getPixels(pixels, 0, box.width(), box.left, box.top, box.width(), box.height())
        val rowInk = IntArray(box.height())
        var left = box.width()
        var right = -1
        for (y in 0 until box.height()) {
            for (x in 0 until box.width()) {
                val color = pixels[y * box.width() + x]
                val alpha = color ushr 24
                val luminance = ((color shr 16 and 0xff) * 299 + (color shr 8 and 0xff) * 587 + (color and 0xff) * 114) / 1000
                if (alpha > 0 && luminance < INK_LUMINANCE) {
                    rowInk[y]++
                    if (x < left) left = x
                    if (x > right) right = x
                }
            }
        }
        val densest = rowInk.maxOrNull() ?: 0
        if (densest == 0) return null
        val first = rowInk.indexOfFirst { it >= CORE_ROW_SHARE * densest }
        val last = rowInk.indexOfLast { it >= CORE_ROW_SHARE * densest }
        val margin = max(2, ((last - first + 1) * CORE_MARGIN).roundToInt())
        return Rect(
            box.left + max(0, left - margin),
            box.top + max(0, first - margin),
            box.left + min(box.width(), right + 1 + margin),
            box.top + min(box.height(), last + 1 + margin),
        )
    }

    private fun decode(steps: Int, classes: Int, scores: FloatArray, crop: Rect, stepWidth: Float): List<PixelWord> {
        val words = ArrayList<PixelWord>()
        val text = StringBuilder()
        var wordStart = -1
        var wordEnd = -1
        var previous = 0
        var confidence = 0f
        var emitted = 0
        val flush = {
            if (text.isNotEmpty()) {
                words.add(PixelWord(text.toString(), RectF(crop.left + wordStart * stepWidth, crop.top.toFloat(),
                    crop.left + (wordEnd + 1) * stepWidth, crop.bottom.toFloat())))
                text.setLength(0)
            }
        }
        for (step in 0 until steps) {
            var best = 0
            var bestScore = scores[step * classes]
            for (index in 1 until classes) {
                val score = scores[step * classes + index]
                if (score > bestScore) {
                    best = index
                    bestScore = score
                }
            }
            if (best != 0 && best != previous) {
                confidence += bestScore
                emitted++
                val character = if (best == classes - 1) " " else dictionary[best - 1]
                if (character.isBlank()) {
                    flush()
                } else if (character !in IGNORED) {
                    if (text.isEmpty()) wordStart = step
                    text.append(character)
                    wordEnd = step
                }
            }
            previous = best
        }
        flush()
        // Lines the model is unsure about are mostly scribbles or drawings.
        return if (emitted == 0 || confidence / emitted < MIN_CONFIDENCE) emptyList() else words
    }
}
