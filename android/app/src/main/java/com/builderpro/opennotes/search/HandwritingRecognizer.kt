package com.builderpro.opennotes.search

import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import android.content.Context
import android.graphics.Bitmap
import com.builderpro.opennotes.R
import java.security.MessageDigest

/** A word and its box, top-left origin; the caller says in which units. */
internal data class WordBox(val text: String, val x: Float, val y: Float, val width: Float, val height: Float)

/**
 * On-device handwriting recognition with the bundled PP-OCRv5 models on ONNX
 * Runtime. Nothing is downloaded or sent: the models ship in the app, and ONNX
 * Runtime collects no telemetry on Android.
 *
 * Not thread safe: NoteSearchModule calls it from one worker thread. The
 * models take about 30 to 60 MB loaded, so they are released when idle.
 */
internal class HandwritingRecognizer(private val context: Context) {
    companion object {
        /** Bump when preprocessing or decoding changes, to rebuild indexes. */
        private const val PIPELINE_VERSION = 1
        // Two threads keep recognition fast enough without heating the device.
        private const val THREADS = 2
    }

    private class Models(
        val id: String,
        val detector: TextDetector,
        val recognizer: TextLineRecognizer,
        val sessions: List<OrtSession>,
    )

    private var models: Models? = null
    /** The id for the configuration it was computed in (device locales). */
    private var cachedId: Pair<String, String>? = null

    /**
     * Identifies the language model in use, which comes from
     * language-qualified resources and so follows the device language.
     */
    fun recognizerId(): String {
        val locales = context.resources.configuration.locales.toLanguageTags()
        cachedId?.let { (forLocales, id) -> if (forLocales == locales) return id }
        val digest = MessageDigest.getInstance("SHA-256").digest(rawBytes(R.raw.ocr_rec_dict))
        val id = "ppocrv5.$PIPELINE_VERSION." + digest.take(6).joinToString("") { String.format("%02x", it) }
        cachedId = locales to id
        return id
    }

    /** Words with boxes normalized to the image (0..1). */
    fun recognize(bitmap: Bitmap): List<WordBox> {
        val loaded = load()
        val width = bitmap.width.toFloat()
        val height = bitmap.height.toFloat()
        return loaded.detector.detect(bitmap)
            .sortedWith(compareBy({ it.top }, { it.left }))
            .flatMap { line -> loaded.recognizer.recognize(bitmap, line) }
            .map { word ->
                WordBox(word.text, word.box.left / width, word.box.top / height,
                    word.box.width() / width, word.box.height() / height)
            }
    }

    /** Frees the models; the next recognition loads them again. */
    fun release() {
        models?.sessions?.forEach { it.close() }
        models = null
    }

    private fun load(): Models {
        val id = recognizerId()
        models?.let { if (it.id == id) return it else release() }
        val env = OrtEnvironment.getEnvironment()
        // Recognition is on-device only. ONNX Runtime's telemetry is also cut
        // off in the manifest (its startup provider is removed); turning it
        // off here covers the environment itself. If it cannot be turned off,
        // the error propagates and nothing is recognized.
        env.setTelemetry(false)
        val options = OrtSession.SessionOptions().apply {
            setIntraOpNumThreads(THREADS)
            setInterOpNumThreads(1)
            setOptimizationLevel(OrtSession.SessionOptions.OptLevel.ALL_OPT)
        }
        options.use {
            val detection = env.createSession(rawBytes(R.raw.ocr_det), options)
            val recognition = try {
                env.createSession(rawBytes(R.raw.ocr_rec), options)
            } catch (error: Exception) {
                detection.close()
                throw error
            }
            val dictionary = String(rawBytes(R.raw.ocr_rec_dict), Charsets.UTF_8).split('\n').let { lines ->
                if (lines.lastOrNull()?.isEmpty() == true) lines.dropLast(1) else lines
            }
            return Models(id, TextDetector(env, detection), TextLineRecognizer(env, recognition, dictionary),
                listOf(detection, recognition)).also { models = it }
        }
    }

    private fun rawBytes(id: Int): ByteArray = context.resources.openRawResource(id).use { it.readBytes() }
}
