package com.builderpro.opennotes.search

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.os.Handler
import android.os.Looper
import android.os.Process
import android.util.Base64
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.bridge.WritableMap
import com.facebook.react.module.annotations.ReactModule
import com.builderpro.opennotes.localFileFor
import java.io.File
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit

/**
 * Search indexing and copy support. Everything runs on the device; no network
 * access, no logging of note content.
 */
@ReactModule(name = NoteSearchModule.NAME)
class NoteSearchModule(private val reactContext: ReactApplicationContext) : ReactContextBaseJavaModule(reactContext) {
    companion object {
        const val NAME = "NoteSearchModule"
        private const val IDLE_RELEASE_SECONDS = 60L
        private const val CLIP_LABEL = "OpenNotes"
        // Larger than any page render (about 8 MP) or selection image (at
        // most 4096 x 4096); anything bigger is refused before decoding.
        private const val MAX_IMAGE_PIXELS = 40_000_000L
        private val PNG_SIGNATURE = byteArrayOf(0x89.toByte(), 0x50, 0x4E, 0x47)
    }

    // One background-priority worker: indexing never competes with drawing.
    private val worker = Executors.newSingleThreadScheduledExecutor { task ->
        Thread({
            Process.setThreadPriority(Process.THREAD_PRIORITY_BACKGROUND)
            task.run()
        }, "OpenNotes-note-search")
    }
    private val recognizer = HandwritingRecognizer(reactContext)
    private var idleRelease: ScheduledFuture<*>? = null
    private var pdfIdleRelease: ScheduledFuture<*>? = null
    private val mainHandler = Handler(Looper.getMainLooper())

    override fun getName() = NAME

    override fun invalidate() {
        worker.execute {
            recognizer.release()
            PdfTextReader.release()
        }
        worker.shutdown()
        super.invalidate()
    }

    private fun submit(promise: Promise, code: String, work: () -> Unit) {
        worker.execute {
            try {
                work()
            } catch (error: Throwable) {
                promise.reject(code, error.message ?: error.javaClass.simpleName, error)
            }
        }
    }

    @ReactMethod
    fun recognizerId(promise: Promise) = submit(promise, "E_RECOGNIZER") { promise.resolve(recognizer.recognizerId()) }

    @ReactMethod
    fun recognizeImage(source: String, promise: Promise) = submit(promise, "E_RECOGNIZE") {
        idleRelease?.cancel(false)
        val bitmap = decodeImage(source)
        try {
            val words = Arguments.createArray()
            recognizer.recognize(bitmap).forEach { words.pushMap(it.toMap()) }
            promise.resolve(words)
        } finally {
            bitmap.recycle()
            // Keep the models for a run of pages, then free their memory.
            idleRelease = worker.schedule(Runnable { recognizer.release() }, IDLE_RELEASE_SECONDS, TimeUnit.SECONDS)
        }
    }

    @ReactMethod
    fun pdfPageWords(fileUri: String, pageNumber: Double, promise: Promise) = submit(promise, "E_PDF_TEXT") {
        pdfIdleRelease?.cancel(false)
        // The document stays open for a run of pages, then is closed.
        pdfIdleRelease = worker.schedule(Runnable { PdfTextReader.release() }, IDLE_RELEASE_SECONDS, TimeUnit.SECONDS)
        val page = PdfTextReader.read(reactContext, localFile(fileUri), pageNumber.toInt())
        val words = Arguments.createArray()
        page.words.forEach { words.pushMap(it.toMap()) }
        promise.resolve(Arguments.createMap().apply {
            putDouble("width", page.width.toDouble())
            putDouble("height", page.height.toDouble())
            putArray("words", words)
        })
    }

    @ReactMethod
    fun layoutTextWords(boxes: ReadableArray, promise: Promise) = submit(promise, "E_TEXT_LAYOUT") {
        val fontScale = reactContext.resources.configuration.fontScale
        val result = Arguments.createArray()
        for (index in 0 until boxes.size()) {
            val box = boxes.getMap(index)
            val words = Arguments.createArray()
            if (box != null && box.hasKey("text") && box.hasKey("fontSize") && box.hasKey("width")) {
                TextBoxWordLayout.words(box.getString("text") ?: "", box.getDouble("fontSize").toFloat(),
                    box.getDouble("width").toFloat(), fontScale).forEach { words.pushMap(it.toMap()) }
            }
            result.pushArray(words)
        }
        promise.resolve(result)
    }

    @ReactMethod
    fun copyImage(source: String, promise: Promise) = submit(promise, "E_COPY_IMAGE") {
        val png = imageBytes(source)
        checkImageSize(png)
        if (png.size < PNG_SIGNATURE.size || !png.copyOfRange(0, PNG_SIGNATURE.size).contentEquals(PNG_SIGNATURE)) {
            throw IllegalArgumentException("Only PNG images can be copied")
        }
        SelectionClipboard.copyPng(reactContext, png, CLIP_LABEL)
        promise.resolve(null)
    }

    @ReactMethod
    fun copyText(text: String, promise: Promise) {
        mainHandler.post {
            try {
                SelectionClipboard.copyText(reactContext, text, CLIP_LABEL)
                promise.resolve(null)
            } catch (error: Throwable) {
                promise.reject("E_COPY_TEXT", error.message ?: error.javaClass.simpleName, error)
            }
        }
    }

    private fun WordBox.toMap(): WritableMap = Arguments.createMap().apply {
        putString("text", text)
        putDouble("x", x.toDouble())
        putDouble("y", y.toDouble())
        putDouble("width", width.toDouble())
        putDouble("height", height.toDouble())
    }

    private fun localFile(uri: String): File =
        localFileFor(uri) ?: throw IllegalArgumentException("Only local files can be read")

    private fun imageBytes(source: String): ByteArray {
        if (source.startsWith("data:")) {
            val comma = source.indexOf(',')
            if (comma < 0) throw IllegalArgumentException("The image data URI is malformed")
            return Base64.decode(source.substring(comma + 1), Base64.DEFAULT)
        }
        return localFile(source).readBytes()
    }

    /** Reads only the image header, so oversized images are never decoded. */
    private fun checkImageSize(bytes: ByteArray) {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) throw IllegalArgumentException("The image could not be decoded")
        if (bounds.outWidth.toLong() * bounds.outHeight > MAX_IMAGE_PIXELS) {
            throw IllegalArgumentException("The image is too large (${bounds.outWidth} x ${bounds.outHeight})")
        }
    }

    private fun decodeImage(source: String): Bitmap {
        val bytes = imageBytes(source)
        checkImageSize(bytes)
        val options = BitmapFactory.Options().apply { inPreferredConfig = Bitmap.Config.ARGB_8888 }
        val decoded = BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)
            ?: throw IllegalArgumentException("The image could not be decoded")
        if (!decoded.hasAlpha()) return decoded
        // Recognition reads dark ink on a light page: flatten transparency onto white.
        val opaque = Bitmap.createBitmap(decoded.width, decoded.height, Bitmap.Config.ARGB_8888)
        Canvas(opaque).apply {
            drawColor(Color.WHITE)
            drawBitmap(decoded, 0f, 0f, null)
        }
        decoded.recycle()
        return opaque
    }
}
