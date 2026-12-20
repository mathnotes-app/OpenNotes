package com.builderpro.opennotes

import android.content.ContentResolver
import android.net.Uri
import android.os.Build
import android.provider.DocumentsContract
import android.provider.DocumentsContract.Document
import java.io.File
import java.io.FileInputStream
import java.io.FileNotFoundException
import java.io.IOException
import java.util.UUID

/** A failure the JS mirror engine understands (see mirrorEnv.ts). */
class PortableException(val code: String, message: String) : Exception(message)

fun portableFailure(error: Throwable): PortableException = when (error) {
    is PortableException -> error
    is SecurityException -> PortableException("E_PERMISSION", "Access to the folder was revoked")
    is FileNotFoundException -> PortableException("E_MISSING", "The folder or file is missing")
    is IOException -> {
        val message = error.message ?: ""
        if (message.contains("ENOSPC") || message.contains("No space", ignoreCase = true)) {
            PortableException("E_FULL", "The storage is full")
        } else {
            PortableException("E_IO", message.ifEmpty { "Storage error" })
        }
    }
    else -> PortableException("E_IO", error.message ?: "Storage error")
}

/**
 * Relative-path file operations inside a Storage Access Framework tree the
 * user picked (ACTION_OPEN_DOCUMENT_TREE). Works with any DocumentsProvider:
 * local storage, SD cards, and sync apps that publish a provider.
 */
class SafTree(private val resolver: ContentResolver, private val tree: Uri) {
    data class Doc(val id: String, val name: String, val mime: String, val size: Long, val modified: Long?, val flags: Int) {
        val isDirectory get() = mime == Document.MIME_TYPE_DIR
    }

    private val rootId: String = DocumentsContract.getTreeDocumentId(tree)

    private fun uriOf(id: String): Uri = DocumentsContract.buildDocumentUriUsingTree(tree, id)

    private val columns = arrayOf(
        Document.COLUMN_DOCUMENT_ID, Document.COLUMN_DISPLAY_NAME, Document.COLUMN_MIME_TYPE,
        Document.COLUMN_SIZE, Document.COLUMN_LAST_MODIFIED, Document.COLUMN_FLAGS,
    )

    private fun read(cursor: android.database.Cursor): Doc = Doc(
        id = cursor.getString(0),
        name = cursor.getString(1) ?: "",
        mime = cursor.getString(2) ?: "",
        size = if (cursor.isNull(3)) 0L else cursor.getLong(3),
        modified = if (cursor.isNull(4) || cursor.getLong(4) <= 0L) null else cursor.getLong(4),
        flags = if (cursor.isNull(5)) 0 else cursor.getInt(5),
    )

    fun root(): Doc {
        val cursor = resolver.query(uriOf(rootId), columns, null, null, null)
            ?: throw PortableException("E_MISSING", "The folder is missing")
        cursor.use {
            if (!it.moveToFirst()) throw PortableException("E_MISSING", "The folder is missing")
            val doc = read(it)
            if (!doc.isDirectory) throw PortableException("E_MISSING", "The folder is missing")
            return doc
        }
    }

    private fun children(parentId: String): List<Doc> {
        val uri = DocumentsContract.buildChildDocumentsUriUsingTree(tree, parentId)
        val cursor = resolver.query(uri, columns, null, null, null)
            ?: throw PortableException("E_MISSING", "The folder is missing")
        return cursor.use { buildList { while (it.moveToNext()) add(read(it)) } }
    }

    /** Exact name first; case-insensitive providers (SD cards) match by case too. */
    private fun child(parentId: String, name: String): Doc? {
        val all = children(parentId)
        return all.firstOrNull { it.name == name } ?: all.firstOrNull { it.name.equals(name, ignoreCase = true) }
    }

    private fun parts(path: String): List<String> {
        val parts = path.split("/")
        if (path.isEmpty() || path.length > 4096 || path.contains("\\") || path.contains('\u0000') ||
            parts.any { it.isEmpty() || it == "." || it == ".." }) {
            throw PortableException("E_INVALID", "Invalid path")
        }
        return parts
    }

    fun find(path: String): Doc? {
        var current = rootId
        val segments = parts(path)
        for ((index, part) in segments.withIndex()) {
            val doc = child(current, part) ?: return null
            if (index == segments.lastIndex) return doc
            if (!doc.isDirectory) return null
            current = doc.id
        }
        return null
    }

    fun identity(doc: Doc): Map<String, Any?> = mapOf("size" to doc.size.toDouble(), "modified" to doc.modified?.toDouble())

    private fun matches(doc: Doc?, size: Long, modified: Long?): Boolean =
        doc != null && !doc.isDirectory && doc.size == size && (modified == null || doc.modified == null || doc.modified == modified)

    /** Creates missing parent directories; returns the relative paths it created. */
    private fun parentOf(path: String, created: MutableList<String>): String {
        var current = rootId
        val segments = parts(path).dropLast(1)
        for ((index, part) in segments.withIndex()) {
            val existing = child(current, part)
            current = when {
                existing == null -> {
                    val uri = DocumentsContract.createDocument(resolver, uriOf(current), Document.MIME_TYPE_DIR, part)
                        ?: throw PortableException("E_IO", "Could not create a folder")
                    created.add(segments.take(index + 1).joinToString("/"))
                    DocumentsContract.getDocumentId(uri)
                }
                existing.isDirectory -> existing.id
                else -> throw PortableException("E_EXISTS", "A file is in the way of a folder")
            }
        }
        return current
    }

    private fun copyInto(target: Uri, source: File) {
        val output = resolver.openOutputStream(target, "wt") ?: throw PortableException("E_IO", "Could not write")
        output.use { out -> FileInputStream(source).use { it.copyTo(out, 256 * 1024) } }
    }

    private fun createFile(parentId: String, name: String, source: File): Doc {
        val uri = DocumentsContract.createDocument(resolver, uriOf(parentId), "application/pdf", name)
            ?: throw PortableException("E_IO", "Could not create the file")
        val created = children(parentId).firstOrNull { it.id == DocumentsContract.getDocumentId(uri) }
        if (created == null || created.name != name) {
            // The provider renamed it ("name (1).pdf"): something else holds the name.
            DocumentsContract.deleteDocument(resolver, uri)
            throw PortableException("E_EXISTS", "The file name is taken")
        }
        copyInto(uri, source)
        return created
    }

    fun write(path: String, source: File): Map<String, Any?> {
        if (!source.isFile) throw PortableException("E_INVALID", "Missing source")
        val created = mutableListOf<String>()
        val parentId = parentOf(path, created)
        val name = parts(path).last()
        val existing = child(parentId, name)
        if (existing != null) {
            if (existing.isDirectory) throw PortableException("E_EXISTS", "A folder has this name")
            copyInto(uriOf(existing.id), source)
            val written = child(parentId, existing.name)
            if (written == null || written.size != source.length()) {
                // Some providers ignore truncation; replace the document instead.
                DocumentsContract.deleteDocument(resolver, uriOf(existing.id))
                createFile(parentId, name, source)
            }
        } else {
            createFile(parentId, name, source)
        }
        val result = find(path) ?: throw PortableException("E_IO", "The file was not saved")
        if (result.size != source.length()) throw PortableException("E_IO", "The file was not saved completely")
        return identity(result) + ("createdDirectories" to created)
    }

    fun move(from: String, to: String, size: Long, modified: Long?): Map<String, Any?> {
        val source = find(from)
        if (!matches(source, size, modified)) throw PortableException("E_CHANGED", "The file changed")
        val caseOnly = from.equals(to, ignoreCase = true)
        if (!caseOnly && find(to) != null) throw PortableException("E_EXISTS", "The destination exists")
        val created = mutableListOf<String>()
        val targetParent = parentOf(to, created)
        val sourceParent = parentOf(from, mutableListOf())
        val name = parts(to).last()
        var uri = uriOf(source!!.id)
        if (targetParent != sourceParent) {
            val movable = Build.VERSION.SDK_INT >= Build.VERSION_CODES.N &&
                (source.flags and Document.FLAG_SUPPORTS_MOVE) != 0
            val moved = if (movable) {
                try { DocumentsContract.moveDocument(resolver, uri, uriOf(sourceParent), uriOf(targetParent)) } catch (_: Exception) { null }
            } else null
            if (moved == null) return copyThenDelete(uri, source, to, created)
            uri = moved
        }
        val current = DocumentsContract.getDocumentId(uri)
        val currentName = children(targetParent).firstOrNull { it.id == current }?.name
        if (currentName != name) {
            val renamed = try {
                if (caseOnly) {
                    val interim = DocumentsContract.renameDocument(resolver, uri, ".opennotes-${UUID.randomUUID()}.pdf") ?: uri
                    DocumentsContract.renameDocument(resolver, interim, name)
                } else {
                    DocumentsContract.renameDocument(resolver, uri, name)
                }
            } catch (_: Exception) { null }
            if (renamed == null) throw PortableException("E_IO", "The provider could not rename the file")
        }
        val result = find(to) ?: throw PortableException("E_IO", "The file was not moved")
        return identity(result) + ("createdDirectories" to created)
    }

    private fun copyThenDelete(uri: Uri, source: Doc, to: String, created: MutableList<String>): Map<String, Any?> {
        val temporary = File.createTempFile("opennotes-move", ".pdf")
        try {
            val input = resolver.openInputStream(uri) ?: throw PortableException("E_IO", "Could not read")
            input.use { inStream -> temporary.outputStream().use { inStream.copyTo(it, 256 * 1024) } }
            if (temporary.length() != source.size) throw PortableException("E_CHANGED", "The file changed")
            val result = write(to, temporary)
            DocumentsContract.deleteDocument(resolver, uri)
            @Suppress("UNCHECKED_CAST")
            val dirs = (result["createdDirectories"] as? List<String>) ?: emptyList()
            return result + ("createdDirectories" to (created + dirs))
        } finally {
            temporary.delete()
        }
    }

    fun remove(path: String, size: Long, modified: Long?): Boolean {
        val doc = find(path)
        if (!matches(doc, size, modified)) return false
        return DocumentsContract.deleteDocument(resolver, uriOf(doc!!.id))
    }

    fun removeEmptyDirectory(path: String): Boolean {
        val doc = find(path) ?: return false
        if (!doc.isDirectory || children(doc.id).isNotEmpty()) return false
        return DocumentsContract.deleteDocument(resolver, uriOf(doc.id))
    }
}
