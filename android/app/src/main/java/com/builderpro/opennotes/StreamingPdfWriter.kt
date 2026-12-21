package com.builderpro.opennotes

import android.graphics.Bitmap
import java.io.BufferedOutputStream
import java.io.File
import java.io.FileOutputStream
import java.io.FilterOutputStream
import java.io.IOException
import java.io.OutputStream
import java.util.Locale
import java.util.zip.Deflater
import java.util.zip.DeflaterOutputStream

/**
 * Writes a PDF whose pages are each one lossless RGB image, streaming every
 * page to disk as it is added. Memory stays at one page however long the
 * notebook is, and page sizes keep fractional points (A4 is 595.28 x 841.89).
 */
internal class StreamingPdfWriter(private val file: File) {
    private val out = CountingOutputStream(BufferedOutputStream(FileOutputStream(file), 1 shl 16))
    private val offsets = HashMap<Int, Long>()
    private val pageIds = ArrayList<Int>()
    private var nextId = FIRST_FREE_ID
    private var writable = true

    private companion object {
        const val CATALOG_ID = 1
        const val PAGES_ID = 2
        const val FIRST_FREE_ID = 3
    }

    init {
        // The binary comment marks the file as binary for transfer tools.
        write("%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n")
    }

    /**
     * Adds a `sheetWidth` x `sheetHeight` point page showing `image` in the
     * rectangle at (`left`, `top`) of size `width` x `height`, measured in
     * points from the sheet's top-left corner. Only the image's RGB is used.
     */
    fun addImagePage(sheetWidth: Double, sheetHeight: Double, image: Bitmap, left: Double, top: Double, width: Double, height: Double) {
        check(writable) { "The PDF is already finished" }
        val imageId = nextId++
        val lengthId = nextId++
        val contentId = nextId++
        val pageId = nextId++

        beginObject(imageId)
        write("<< /Type /XObject /Subtype /Image /Width ${image.width} /Height ${image.height} " +
            "/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length $lengthId 0 R >>\nstream\n")
        val start = out.count
        writePixels(image)
        val length = out.count - start
        write("\nendstream\nendobj\n")
        beginObject(lengthId)
        write("$length\nendobj\n")

        // PDF space starts at the bottom-left corner.
        val content = "q\n${number(width)} 0 0 ${number(height)} ${number(left)} ${number(sheetHeight - top - height)} cm\n/Im0 Do\nQ\n"
        val contentBytes = content.toByteArray(Charsets.ISO_8859_1)
        beginObject(contentId)
        write("<< /Length ${contentBytes.size} >>\nstream\n")
        out.write(contentBytes)
        write("endstream\nendobj\n")

        beginObject(pageId)
        write("<< /Type /Page /Parent $PAGES_ID 0 R /MediaBox [0 0 ${number(sheetWidth)} ${number(sheetHeight)}] " +
            "/Resources << /XObject << /Im0 $imageId 0 R >> >> /Contents $contentId 0 R >>\nendobj\n")
        pageIds.add(pageId)
    }

    fun finish() {
        check(writable) { "The PDF is already finished" }
        if (pageIds.isEmpty()) throw IOException("The PDF has no pages")
        writable = false
        try {
            beginObject(PAGES_ID)
            write("<< /Type /Pages /Kids [${pageIds.joinToString(" ") { "$it 0 R" }}] /Count ${pageIds.size} >>\nendobj\n")
            beginObject(CATALOG_ID)
            write("<< /Type /Catalog /Pages $PAGES_ID 0 R >>\nendobj\n")
            val xref = out.count
            val size = nextId
            val table = StringBuilder("xref\n0 $size\n0000000000 65535 f \n")
            for (id in 1 until size) {
                val offset = offsets[id] ?: throw IOException("PDF object $id was never written")
                table.append(String.format(Locale.US, "%010d 00000 n \n", offset))
            }
            table.append("trailer\n<< /Size $size /Root $CATALOG_ID 0 R >>\nstartxref\n$xref\n%%EOF\n")
            write(table.toString())
            out.close()
        } catch (e: Exception) {
            abort()
            throw e
        }
    }

    /** Closes and deletes a PDF that will not be finished. */
    fun abort() {
        writable = false
        try {
            out.close()
        } catch (closeError: IOException) {
            // The file is deleted next; a failed close leaves nothing to keep.
        }
        file.delete()
    }

    private fun writePixels(image: Bitmap) {
        val deflater = Deflater(Deflater.BEST_SPEED)
        try {
            val zip = DeflaterOutputStream(KeepOpen(out), deflater, 1 shl 16)
            val row = IntArray(image.width)
            val bytes = ByteArray(image.width * 3)
            for (y in 0 until image.height) {
                image.getPixels(row, 0, image.width, 0, y, image.width, 1)
                for (x in row.indices) {
                    val pixel = row[x]
                    bytes[3 * x] = (pixel shr 16).toByte()
                    bytes[3 * x + 1] = (pixel shr 8).toByte()
                    bytes[3 * x + 2] = pixel.toByte()
                }
                zip.write(bytes)
            }
            zip.finish()
        } finally {
            deflater.end()
        }
    }

    private fun beginObject(id: Int) {
        offsets[id] = out.count
        write("$id 0 obj\n")
    }

    private fun write(text: String) = out.write(text.toByteArray(Charsets.ISO_8859_1))

    /** A PDF number: no exponent, at most four decimals. */
    private fun number(value: Double): String {
        if (!value.isFinite()) throw IOException("Invalid PDF number")
        val text = String.format(Locale.US, "%.4f", value).trimEnd('0').trimEnd('.')
        return if (text == "-0") "0" else text
    }

    private class CountingOutputStream(stream: OutputStream) : FilterOutputStream(stream) {
        var count = 0L
            private set

        override fun write(b: Int) {
            out.write(b)
            count++
        }

        override fun write(b: ByteArray, off: Int, len: Int) {
            out.write(b, off, len)
            count += len
        }
    }

    /** Lets the deflater finish its stream without closing the file. */
    private class KeepOpen(stream: OutputStream) : FilterOutputStream(stream) {
        override fun write(b: ByteArray, off: Int, len: Int) = out.write(b, off, len)
        override fun close() = flush()
    }
}
