package com.builderpro.opennotes

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Typeface
import android.net.Uri
import android.text.Layout
import android.text.StaticLayout
import android.text.TextPaint
import android.util.Base64
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.bridge.ReadableMap
import java.io.File
import java.io.IOException
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * Writes an exported notebook PDF from page rasters and overlays without a
 * WebView. Each page's layers (printLayers() in src/services/printLayers.ts)
 * are drawn the way src/services/pdfExportHtml.ts lays them out onto one
 * opaque bitmap at the page raster's resolution, which is streamed to the file.
 */
internal class RasterPdfWriter(private val output: File) {
    private val pdf = StreamingPdfWriter(output)

    companion object {
        // Must match TEXT_PADDING, IMAGE_CORNER_RADIUS and TEXT_LINE_HEIGHT in printLayers.ts.
        private const val TEXT_PADDING = 8f
        private const val IMAGE_CORNER_RADIUS = 4f
        private const val TEXT_LINE_HEIGHT = 1.25f
        /** A page bitmap larger than this is a corrupt request, not a page. */
        private const val MAX_PAGE_PIXELS = 48_000_000L
        private const val STALE_AFTER_MS = 24L * 60 * 60 * 1000

        /** Removes outputs a crashed export left behind; current exports are newer. */
        fun removeStale(directory: File) {
            val cutoff = System.currentTimeMillis() - STALE_AFTER_MS
            directory.listFiles()?.filter { it.isFile && it.lastModified() < cutoff }?.forEach { it.delete() }
        }
    }

    fun addPage(page: ReadableMap) {
        val sheet = page.requireMap("sheet")
        val layout = page.requireMap("layout")
        val sheetWidth = sheet.requireDouble("width")
        val sheetHeight = sheet.requireDouble("height")
        val layoutWidth = layout.requireDouble("width")
        val layoutHeight = layout.requireDouble("height")
        if (sheetWidth <= 0 || sheetHeight <= 0 || layoutWidth <= 0 || layoutHeight <= 0) {
            throw IOException("A printed page has no size")
        }
        val layers = page.getArray("layers") ?: throw IOException("A printed page has no layers")
        val composite = compose(layers, layoutWidth, layoutHeight)
        try {
            // Centered on the sheet at a uniform scale, as the HTML printer does.
            val scale = min(sheetWidth / layoutWidth, sheetHeight / layoutHeight)
            val contentWidth = layoutWidth * scale
            val contentHeight = layoutHeight * scale
            pdf.addImagePage(sheetWidth, sheetHeight, composite,
                (sheetWidth - contentWidth) / 2, (sheetHeight - contentHeight) / 2, contentWidth, contentHeight)
        } finally {
            composite.recycle()
        }
    }

    /** Draws every layer, bottom first, onto one opaque bitmap at the page raster's resolution. */
    private fun compose(layers: ReadableArray, layoutWidth: Double, layoutHeight: Double): Bitmap {
        if (layers.size() == 0) throw IOException("A printed page has no layers")
        val first = layers.getMap(0) ?: throw IOException("A printed layer is missing")
        if (first.getString("kind") != "raster") throw IOException("A printed page must start with its raster")
        val background = decode(first.requireString("uri"))
        try {
            // Pixels per layout unit, taken from the page raster.
            val density = background.width / layoutWidth
            val width = max(1, (layoutWidth * density).roundToInt())
            val height = max(1, (layoutHeight * density).roundToInt())
            if (width.toLong() * height > MAX_PAGE_PIXELS) throw IOException("A printed page is too large")
            val composite = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
            try {
                val canvas = Canvas(composite)
                canvas.drawColor(Color.WHITE)
                canvas.scale(width / layoutWidth.toFloat(), height / layoutHeight.toFloat())
                drawRaster(canvas, background, layoutWidth.toFloat(), layoutHeight.toFloat())
                for (index in 1 until layers.size()) {
                    val layer = layers.getMap(index) ?: throw IOException("A printed layer is missing")
                    when (val kind = layer.getString("kind")) {
                        "raster" -> withBitmap(layer.requireString("uri")) {
                            drawRaster(canvas, it, layoutWidth.toFloat(), layoutHeight.toFloat())
                        }
                        "image" -> withBitmap(layer.requireString("uri")) { drawImage(canvas, layer, it) }
                        "text" -> drawText(canvas, layer)
                        else -> throw IOException("Unknown printed layer: $kind")
                    }
                }
                return composite
            } catch (e: Throwable) {
                composite.recycle()
                throw e
            }
        } finally {
            background.recycle()
        }
    }

    /** Completes the PDF and returns its file. */
    fun finish(): File {
        pdf.finish()
        return output
    }

    fun cancel() = pdf.abort()

    private inline fun withBitmap(uri: String, draw: (Bitmap) -> Unit) {
        val bitmap = decode(uri)
        try {
            draw(bitmap)
        } finally {
            bitmap.recycle()
        }
    }

    private fun decode(uri: String): Bitmap {
        return when {
            uri.startsWith("data:") -> {
                val comma = uri.indexOf(',')
                if (comma < 0 || !uri.substring(0, comma).endsWith(";base64")) throw IOException("Unsupported image data")
                val bytes = Base64.decode(uri.substring(comma + 1), Base64.DEFAULT)
                BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
            }
            uri.startsWith("file://") -> BitmapFactory.decodeFile(Uri.parse(uri).path)
            else -> throw IOException("Unsupported image location")
        } ?: throw IOException("A page image could not be read")
    }

    /** CSS object-fit: contain inside the page box. */
    private fun drawRaster(canvas: Canvas, bitmap: Bitmap, width: Float, height: Float) {
        val fit = min(width / bitmap.width, height / bitmap.height)
        val drawWidth = bitmap.width * fit
        val drawHeight = bitmap.height * fit
        val left = (width - drawWidth) / 2
        val top = (height - drawHeight) / 2
        canvas.drawBitmap(bitmap, null, RectF(left, top, left + drawWidth, top + drawHeight), Paint(Paint.FILTER_BITMAP_FLAG))
    }

    /** A rotated, round-cornered box whose image covers `image` (CSS object-fit: cover). */
    private fun drawImage(canvas: Canvas, layer: ReadableMap, bitmap: Bitmap) {
        val x = layer.requireDouble("x").toFloat()
        val y = layer.requireDouble("y").toFloat()
        val width = layer.requireDouble("width").toFloat()
        val height = layer.requireDouble("height").toFloat()
        val image = layer.requireMap("image")
        val box = RectF(
            image.requireDouble("left").toFloat(), image.requireDouble("top").toFloat(), 0f, 0f,
        ).apply {
            right = left + image.requireDouble("width").toFloat()
            bottom = top + image.requireDouble("height").toFloat()
        }
        canvas.save()
        canvas.translate(x + width / 2, y + height / 2)
        canvas.rotate(layer.requireDouble("rotation").toFloat())
        canvas.translate(-width / 2, -height / 2)
        canvas.clipPath(Path().apply {
            addRoundRect(RectF(0f, 0f, width, height), IMAGE_CORNER_RADIUS, IMAGE_CORNER_RADIUS, Path.Direction.CW)
        })
        canvas.clipRect(box)
        val cover = max(box.width() / bitmap.width, box.height() / bitmap.height)
        val drawWidth = bitmap.width * cover
        val drawHeight = bitmap.height * cover
        val left = box.left + (box.width() - drawWidth) / 2
        val top = box.top + (box.height() - drawHeight) / 2
        canvas.drawBitmap(bitmap, null, RectF(left, top, left + drawWidth, top + drawHeight), Paint(Paint.FILTER_BITMAP_FLAG))
        canvas.restore()
    }

    /** Wrapped text with the HTML text box's padding, line height and clipping. */
    private fun drawText(canvas: Canvas, layer: ReadableMap) {
        val x = layer.requireDouble("x").toFloat()
        val y = layer.requireDouble("y").toFloat()
        val width = layer.requireDouble("width").toFloat()
        val height = layer.requireDouble("height").toFloat()
        val fontSize = layer.requireDouble("fontSize").toFloat()
        val paint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
            textSize = fontSize
            typeface = Typeface.SANS_SERIF
            color = cssColor(layer.requireString("color"))
        }
        val metrics = paint.fontMetrics
        val leading = TEXT_LINE_HEIGHT * fontSize - (metrics.descent - metrics.ascent)
        val content = layer.requireString("content")
        val textWidth = max(1, (width - 2 * TEXT_PADDING).roundToInt())
        val text = StaticLayout.Builder.obtain(content, 0, content.length, paint, textWidth)
            .setAlignment(Layout.Alignment.ALIGN_NORMAL)
            .setIncludePad(false)
            .setLineSpacing(leading, 1f)
            .build()
        canvas.save()
        canvas.clipRect(x, y, x + width, y + height)
        // CSS splits the extra line height above and below each line.
        canvas.translate(x + TEXT_PADDING, y + TEXT_PADDING + leading / 2)
        text.draw(canvas)
        canvas.restore()
    }

    /** #rgb, #rgba, #rrggbb and #rrggbbaa, as printLayers() allows. */
    private fun cssColor(value: String): Int {
        val hex = value.removePrefix("#")
        val full = if (hex.length == 3 || hex.length == 4) hex.map { "$it$it" }.joinToString("") else hex
        return when (full.length) {
            6 -> Color.parseColor("#$full")
            8 -> Color.parseColor("#" + full.substring(6, 8) + full.substring(0, 6))
            else -> throw IOException("Invalid text color")
        }
    }

    private fun ReadableMap.requireMap(key: String): ReadableMap =
        getMap(key) ?: throw IOException("A printed page is missing $key")

    private fun ReadableMap.requireString(key: String): String =
        getString(key) ?: throw IOException("A printed page is missing $key")

    private fun ReadableMap.requireDouble(key: String): Double {
        if (!hasKey(key) || isNull(key)) throw IOException("A printed page is missing $key")
        val value = getDouble(key)
        if (!value.isFinite()) throw IOException("A printed page has an invalid $key")
        return value
    }
}
