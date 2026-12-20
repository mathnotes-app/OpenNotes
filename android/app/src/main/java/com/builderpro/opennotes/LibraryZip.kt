package com.builderpro.opennotes

import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.util.zip.CRC32
import java.util.zip.CheckedInputStream
import java.util.zip.ZipEntry
import java.util.zip.ZipFile
import java.util.zip.ZipOutputStream

/**
 * Library archive writer and reader over java.util.zip (ZIP64-capable on
 * API 24+). Imported archives are untrusted: names are validated by the
 * caller's plan, output per entry is capped at its declared size and the
 * caller's budget, and every CRC is verified.
 */
class LibraryZipWriter(val file: File) {
    private val output = ZipOutputStream(FileOutputStream(file))
    private val names = HashSet<String>()
    @Volatile var cancelled = false

    private fun checkName(name: String) {
        val parts = name.split("/")
        if (name.isEmpty() || name.startsWith("/") || name.contains("\\") || name.contains('\u0000') ||
            parts.any { it.isEmpty() || it == "." || it == ".." } || !names.add(name.lowercase())) {
            throw PortableException("E_ARCHIVE_MALFORMED", "Invalid entry name")
        }
    }

    fun addFile(name: String, source: File, compress: Boolean) {
        checkName(name)
        val entry = ZipEntry(name)
        if (compress) {
            entry.method = ZipEntry.DEFLATED
        } else {
            // STORED entries need their size and CRC before the data.
            val crc = CRC32()
            FileInputStream(source).use { input ->
                val buffer = ByteArray(256 * 1024)
                while (true) {
                    if (cancelled) throw PortableException("E_CANCELLED", "Cancelled")
                    val count = input.read(buffer)
                    if (count < 0) break
                    crc.update(buffer, 0, count)
                }
            }
            entry.method = ZipEntry.STORED
            entry.size = source.length()
            entry.compressedSize = source.length()
            entry.crc = crc.value
        }
        output.putNextEntry(entry)
        FileInputStream(source).use { input ->
            val buffer = ByteArray(256 * 1024)
            while (true) {
                if (cancelled) throw PortableException("E_CANCELLED", "Cancelled")
                val count = input.read(buffer)
                if (count < 0) break
                output.write(buffer, 0, count)
            }
        }
        output.closeEntry()
    }

    fun addText(name: String, text: String) {
        checkName(name)
        output.putNextEntry(ZipEntry(name).apply { method = ZipEntry.DEFLATED })
        output.write(text.toByteArray(Charsets.UTF_8))
        output.closeEntry()
    }

    fun finish() {
        output.finish()
        output.close()
    }

    fun abort() {
        try { output.close() } catch (_: Exception) { }
        file.delete()
    }
}

object LibraryZipReader {
    fun list(file: File, maxEntries: Int): List<Map<String, Any>> = ZipFile(file, Charsets.UTF_8).use { zip ->
        if (zip.size() > maxEntries) throw PortableException("E_ARCHIVE_TOO_LARGE", "Too many files")
        zip.entries().toList().map { entry ->
            mapOf(
                "name" to entry.name,
                "size" to (if (entry.size < 0) -1.0 else entry.size.toDouble()),
                "isDirectory" to entry.isDirectory,
                "isSymlink" to false,
            )
        }
    }

    /** Extracts the named entries to their targets; returns bytes written. */
    fun extract(file: File, items: List<Pair<String, File>>, budget: Long): Long {
        var remaining = budget
        var total = 0L
        ZipFile(file, Charsets.UTF_8).use { zip ->
            for ((name, target) in items) {
                val entry = zip.getEntry(name) ?: throw PortableException("E_ARCHIVE_MALFORMED", "Missing entry")
                if (entry.isDirectory) throw PortableException("E_ARCHIVE_MALFORMED", "Invalid entry")
                val declared = entry.size
                if (declared > remaining) throw PortableException("E_ARCHIVE_TOO_LARGE", "The archive is too large")
                val cap = if (declared >= 0) declared else remaining
                target.parentFile?.mkdirs()
                var written = 0L
                var complete = false
                try {
                    val crc = CRC32()
                    CheckedInputStream(zip.getInputStream(entry), crc).use { input ->
                        FileOutputStream(target).use { out ->
                            val buffer = ByteArray(256 * 1024)
                            while (true) {
                                val count = input.read(buffer)
                                if (count < 0) break
                                written += count
                                // A declared size is a promise; a size bomb breaks it here.
                                if (written > cap) throw PortableException("E_ARCHIVE_TOO_LARGE", "The archive is too large")
                                out.write(buffer, 0, count)
                            }
                            out.fd.sync()
                        }
                    }
                    if ((declared >= 0 && written != declared) || (entry.crc >= 0 && crc.value != entry.crc)) {
                        throw PortableException("E_ARCHIVE_MALFORMED", "Checksum mismatch")
                    }
                    complete = true
                } finally {
                    if (!complete) target.delete()
                }
                remaining -= written
                total += written
            }
        }
        return total
    }
}
