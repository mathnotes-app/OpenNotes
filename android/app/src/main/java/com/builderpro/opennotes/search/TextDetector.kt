package com.builderpro.opennotes.search

import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import android.graphics.Bitmap
import android.graphics.RectF
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * PP-OCRv5 text detection (DB). Finds text line boxes in a page image.
 *
 * Mirrors PaddleOCR's DBPostProcess with axis-aligned boxes: the probability
 * map is thresholded, each connected region is scored by its mean probability
 * and expanded by area * unclipRatio / perimeter, as the model's shrunk text
 * kernels require.
 */
internal class TextDetector(private val env: OrtEnvironment, private val session: OrtSession) {
    companion object {
        private const val LONG_SIDE = 960
        private const val THRESHOLD = 0.3f
        private const val BOX_THRESHOLD = 0.6f
        private const val UNCLIP_RATIO = 1.5f
        private const val MAX_CANDIDATES = 1000
        private val MEAN = floatArrayOf(0.485f, 0.456f, 0.406f)
        private val STD = floatArrayOf(0.229f, 0.224f, 0.225f)
    }

    /** Text line boxes in the bitmap's pixel coordinates. */
    fun detect(bitmap: Bitmap): List<RectF> {
        val scale = LONG_SIDE.toFloat() / max(bitmap.width, bitmap.height)
        val width = max(32, (bitmap.width * scale / 32f).roundToInt() * 32)
        val height = max(32, (bitmap.height * scale / 32f).roundToInt() * 32)
        val resized = Bitmap.createScaledBitmap(bitmap, width, height, true)
        val pixels = IntArray(width * height)
        resized.getPixels(pixels, 0, width, 0, 0, width, height)
        if (resized !== bitmap) resized.recycle()

        // The model was trained on BGR images normalized per channel.
        val probability = runOnPixels(env, session, pixels, width, height) { channel, value ->
            (value / 255f - MEAN[channel]) / STD[channel]
        }.values
        val plane = width * height
        if (probability.size != plane) throw IllegalStateException("Unexpected detection output size ${probability.size}")
        return regions(probability, width, height).map { box ->
            RectF(
                max(0f, box.left * bitmap.width / width),
                max(0f, box.top * bitmap.height / height),
                min(bitmap.width.toFloat(), box.right * bitmap.width / width),
                min(bitmap.height.toFloat(), box.bottom * bitmap.height / height),
            )
        }.filter { it.width() >= 2f && it.height() >= 2f }
    }

    private fun regions(probability: FloatArray, width: Int, height: Int): List<RectF> {
        val labels = IntArray(probability.size)
        val stack = IntArray(probability.size)
        val boxes = ArrayList<RectF>()
        var label = 0
        for (start in probability.indices) {
            if (probability[start] <= THRESHOLD || labels[start] != 0) continue
            label++
            var size = 0
            stack[size++] = start
            labels[start] = label
            var left = width
            var right = 0
            var top = height
            var bottom = 0
            var total = 0f
            var count = 0
            while (size > 0) {
                val index = stack[--size]
                val x = index % width
                val y = index / width
                total += probability[index]
                count++
                if (x < left) left = x
                if (x > right) right = x
                if (y < top) top = y
                if (y > bottom) bottom = y
                // 4-connected neighbours.
                if (x > 0) size = visit(index - 1, label, probability, labels, stack, size)
                if (x < width - 1) size = visit(index + 1, label, probability, labels, stack, size)
                if (y > 0) size = visit(index - width, label, probability, labels, stack, size)
                if (y < height - 1) size = visit(index + width, label, probability, labels, stack, size)
            }
            val boxWidth = (right - left + 1).toFloat()
            val boxHeight = (bottom - top + 1).toFloat()
            if (min(boxWidth, boxHeight) < 3f || total / count < BOX_THRESHOLD) continue
            val distance = boxWidth * boxHeight * UNCLIP_RATIO / (2f * (boxWidth + boxHeight))
            boxes.add(RectF(left - distance, top - distance, right + 1 + distance, bottom + 1 + distance))
            if (boxes.size >= MAX_CANDIDATES) break
        }
        return boxes
    }

    private fun visit(index: Int, label: Int, probability: FloatArray, labels: IntArray, stack: IntArray, size: Int): Int {
        if (probability[index] <= THRESHOLD || labels[index] != 0) return size
        labels[index] = label
        stack[size] = index
        return size + 1
    }
}
