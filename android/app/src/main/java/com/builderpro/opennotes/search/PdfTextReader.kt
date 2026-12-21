package com.builderpro.opennotes.search

import android.content.Context
import com.tom_roush.pdfbox.android.PDFBoxResourceLoader
import com.tom_roush.pdfbox.pdmodel.PDDocument
import com.tom_roush.pdfbox.text.PDFTextStripper
import com.tom_roush.pdfbox.text.TextPosition
import java.io.File
import kotlin.math.max

/** A PDF page's size in points and its words normalized to that size. */
internal data class PdfPageText(val width: Float, val height: Float, val words: List<WordBox>)

/**
 * Reads a PDF page's text layer with word positions using PdfBox-Android
 * (Android's own PdfRenderer exposes text only from Android 15).
 *
 * Positions are in the page's displayed orientation and crop box, the same
 * frame PdfRenderer draws in (PdfLoader fits that frame into the page).
 *
 * Indexing reads a PDF page after page, so the last document stays open
 * until it changes on disk, another PDF is read, or release() is called.
 * Not thread safe: NoteSearchModule calls it from its one worker thread.
 */
internal object PdfTextReader {
    private var initialized = false
    private var open: OpenDocument? = null

    private class OpenDocument(val path: String, val modified: Long, val document: PDDocument)

    fun release() {
        open?.document?.close()
        open = null
    }

    private fun document(file: File): PDDocument {
        val modified = file.lastModified()
        open?.let { if (it.path == file.absolutePath && it.modified == modified) return it.document }
        release()
        return PDDocument.load(file).also { open = OpenDocument(file.absolutePath, modified, it) }
    }

    fun read(context: Context, file: File, pageNumber: Int): PdfPageText {
        if (!initialized) {
            PDFBoxResourceLoader.init(context.applicationContext)
            initialized = true
        }
        document(file).let { document ->
            if (pageNumber < 1 || pageNumber > document.numberOfPages) {
                throw IllegalArgumentException("PDF page $pageNumber does not exist")
            }
            val page = document.getPage(pageNumber - 1)
            val box = page.cropBox
            val rotated = page.rotation % 180 != 0
            val width = if (rotated) box.height else box.width
            val height = if (rotated) box.width else box.height
            if (width <= 0f || height <= 0f) throw IllegalArgumentException("The PDF page has no size")
            val collector = WordCollector(width, height)
            collector.sortByPosition = true
            collector.startPage = pageNumber
            collector.endPage = pageNumber
            collector.getText(document)
            return PdfPageText(width, height, collector.words)
        }
    }

    private class WordCollector(private val pageWidth: Float, private val pageHeight: Float) : PDFTextStripper() {
        val words = ArrayList<WordBox>()

        override fun writeString(text: String, textPositions: MutableList<TextPosition>) {
            val word = ArrayList<TextPosition>()
            for (position in textPositions) {
                if (position.unicode.isNullOrBlank()) {
                    flush(word)
                } else {
                    word.add(position)
                }
            }
            flush(word)
        }

        private fun flush(word: MutableList<TextPosition>) {
            if (word.isEmpty()) return
            val text = word.joinToString("") { it.unicode }
            val left = word.minOf { it.xDirAdj }
            val right = word.maxOf { it.xDirAdj + it.widthDirAdj }
            // yDirAdj is the baseline measured from the top; heightDir is
            // about the cap height, so descenders get a quarter more.
            val height = max(1f, word.maxOf { it.heightDir })
            val baseline = word.maxOf { it.yDirAdj }
            val top = baseline - height
            if (right > left) {
                words.add(WordBox(text, left / pageWidth, top / pageHeight,
                    (right - left) / pageWidth, height * 1.25f / pageHeight))
            }
            word.clear()
        }
    }
}
