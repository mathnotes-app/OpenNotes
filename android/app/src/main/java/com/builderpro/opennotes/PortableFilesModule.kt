package com.builderpro.opennotes

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.DocumentsContract
import com.facebook.react.bridge.ActivityEventListener
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.bridge.WritableMap
import com.facebook.react.module.annotations.ReactModule
import java.io.File
import java.security.MessageDigest
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.zip.ZipException

/**
 * PDF mirror destination (a folder picked with ACTION_OPEN_DOCUMENT_TREE, kept
 * with a persistable permission) and library archives. All work runs off the
 * React Native module thread. Android has no iCloud destination.
 */
@ReactModule(name = PortableFilesModule.NAME)
class PortableFilesModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext), ActivityEventListener {

    companion object {
        const val NAME = "PortableFiles"
        private const val PICK_FOLDER = 4711
        private const val PREFS = "opennotes.portable"
        private const val TREE_KEY = "pdfMirrorTree"
    }

    private val worker = Executors.newSingleThreadExecutor()
    private val archiveWorker = Executors.newSingleThreadExecutor()
    private val writers = ConcurrentHashMap<String, LibraryZipWriter>()
    private var pickPromise: Promise? = null

    init { reactContext.addActivityEventListener(this) }

    override fun getName() = NAME

    private val prefs get() = reactContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    private fun storedTree(): Uri? = prefs.getString(TREE_KEY, null)?.let(Uri::parse)

    private fun run(promise: Promise, archive: Boolean = false, work: () -> Any?) {
        (if (archive) archiveWorker else worker).execute {
            try {
                promise.resolve(toBridge(work()))
            } catch (error: ZipException) {
                promise.reject("E_ARCHIVE_MALFORMED", error.message ?: "Invalid archive")
            } catch (error: IllegalArgumentException) {
                promise.reject("E_ARCHIVE_MALFORMED", error.message ?: "Invalid archive")
            } catch (error: Throwable) {
                val failure = portableFailure(error)
                promise.reject(failure.code, failure.message)
            }
        }
    }

    private fun toBridge(value: Any?): Any? = when (value) {
        is Map<*, *> -> Arguments.createMap().also { map -> value.forEach { (key, item) -> put(map, key as String, item) } }
        is List<*> -> Arguments.createArray().also { array ->
            value.forEach { item ->
                when (val converted = toBridge(item)) {
                    null -> array.pushNull()
                    is String -> array.pushString(converted)
                    is Double -> array.pushDouble(converted)
                    is Boolean -> array.pushBoolean(converted)
                    is WritableMap -> array.pushMap(converted)
                    else -> array.pushString(converted.toString())
                }
            }
        }
        else -> value
    }

    private fun put(map: WritableMap, key: String, value: Any?) {
        when (val converted = toBridge(value)) {
            null -> map.putNull(key)
            is String -> map.putString(key, converted)
            is Double -> map.putDouble(key, converted)
            is Long -> map.putDouble(key, converted.toDouble())
            is Int -> map.putInt(key, converted)
            is Boolean -> map.putBoolean(key, converted)
            is WritableMap -> map.putMap(key, converted)
            is com.facebook.react.bridge.WritableArray -> map.putArray(key, converted)
            else -> map.putString(key, converted.toString())
        }
    }

    private fun hash(value: String): String = MessageDigest.getInstance("SHA-256")
        .digest(value.toByteArray()).take(12).joinToString("") { "%02x".format(it) }

    private fun hasPermission(tree: Uri): Boolean = reactContext.contentResolver.persistedUriPermissions
        .any { it.uri == tree && it.isReadPermission && it.isWritePermission }

    private fun tree(): SafTree {
        val uri = storedTree() ?: throw PortableException("E_NONE", "No folder chosen")
        if (!hasPermission(uri)) throw PortableException("E_PERMISSION", "Access to the folder was revoked")
        return SafTree(reactContext.contentResolver, uri).also { it.root() }
    }

    private fun folderState(): Map<String, Any?> {
        val uri = storedTree() ?: return mapOf("state" to "none")
        if (!hasPermission(uri)) return mapOf("state" to "permission")
        return try {
            val root = SafTree(reactContext.contentResolver, uri).root()
            mapOf("state" to "ready", "id" to hash(uri.toString()), "name" to root.name)
        } catch (error: Throwable) {
            mapOf("state" to if (portableFailure(error).code == "E_PERMISSION") "permission" else "missing")
        }
    }

    private fun requireFolder(kind: String) {
        if (kind != "folder") throw PortableException("E_UNAVAILABLE", "Only picked folders are available on Android")
    }

    private fun fileOf(uri: String): File {
        val parsed = Uri.parse(uri)
        if (parsed.scheme != "file" || parsed.path.isNullOrEmpty()) throw PortableException("E_INVALID", "Expected a file URI")
        return File(parsed.path!!)
    }

    // Folder picker

    @ReactMethod
    fun pickFolder(promise: Promise) {
        val activity = reactContext.currentActivity
        if (activity == null || pickPromise != null) {
            promise.reject("E_PICKER", "Cannot show the folder picker")
            return
        }
        pickPromise = promise
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).addFlags(
            Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION or
                Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION or Intent.FLAG_GRANT_PREFIX_URI_PERMISSION,
        )
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            intent.putExtra(DocumentsContract.EXTRA_INITIAL_URI, initialPickerLocation())
        }
        try {
            activity.startActivityForResult(intent, PICK_FOLDER)
        } catch (error: Exception) {
            pickPromise = null
            promise.reject("E_PICKER", "No folder picker is available", error)
        }
    }

    /** Opens the picker at the folder chosen before, or at the shared Documents folder. */
    private fun initialPickerLocation(): Uri {
        val previous = storedTree()?.let { tree ->
            try {
                DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree))
            } catch (error: IllegalArgumentException) {
                null
            }
        }
        return previous ?: DocumentsContract.buildDocumentUri("com.android.externalstorage.documents", "primary:Documents")
    }

    override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
        if (requestCode != PICK_FOLDER) return
        val promise = pickPromise ?: return
        pickPromise = null
        val uri = data?.data
        if (resultCode != Activity.RESULT_OK || uri == null) {
            promise.resolve(null)
            return
        }
        worker.execute {
            try {
                val flags = Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                reactContext.contentResolver.takePersistableUriPermission(uri, flags)
                val previous = storedTree()
                if (previous != null && previous != uri && hasPermission(previous)) {
                    reactContext.contentResolver.releasePersistableUriPermission(previous, flags)
                }
                prefs.edit().putString(TREE_KEY, uri.toString()).apply()
                promise.resolve(toBridge(folderState()))
            } catch (error: SecurityException) {
                promise.resolve(toBridge(mapOf("state" to "permission")))
            }
        }
    }

    override fun onNewIntent(intent: Intent) {}

    @ReactMethod fun folderInfo(promise: Promise) = run(promise) { folderState() }

    @ReactMethod fun forgetFolder(promise: Promise) = run(promise) {
        storedTree()?.let { uri ->
            if (hasPermission(uri)) {
                reactContext.contentResolver.releasePersistableUriPermission(
                    uri, Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION,
                )
            }
        }
        prefs.edit().remove(TREE_KEY).apply()
        null
    }

    @ReactMethod fun driveInfo(promise: Promise) = run(promise) { mapOf("state" to "unavailable") }

    // Destination file operations

    @ReactMethod fun stat(kind: String, folder: String, path: String, promise: Promise) = run(promise) {
        requireFolder(kind)
        val tree = tree()
        tree.find(path)?.let { if (it.isDirectory) mapOf("size" to -1.0, "modified" to null, "directory" to true) else tree.identity(it) }
    }

    @ReactMethod fun writeFile(kind: String, folder: String, path: String, source: String, promise: Promise) = run(promise) {
        requireFolder(kind)
        tree().write(path, fileOf(source))
    }

    @ReactMethod
    fun moveFile(kind: String, folder: String, from: String, to: String, size: Double, modified: Double, promise: Promise) = run(promise) {
        requireFolder(kind)
        tree().move(from, to, size.toLong(), if (modified < 0) null else modified.toLong())
    }

    @ReactMethod
    fun removeFile(kind: String, folder: String, path: String, size: Double, modified: Double, promise: Promise) = run(promise) {
        requireFolder(kind)
        tree().remove(path, size.toLong(), if (modified < 0) null else modified.toLong())
    }

    @ReactMethod fun removeEmptyDirectory(kind: String, folder: String, path: String, promise: Promise) = run(promise) {
        requireFolder(kind)
        tree().removeEmptyDirectory(path)
    }

    @ReactMethod fun readText(kind: String, folder: String, path: String, promise: Promise) = run(promise) {
        throw PortableException("E_UNAVAILABLE", "Not available on Android")
    }

    @ReactMethod fun writeText(kind: String, folder: String, path: String, text: String, promise: Promise) = run(promise) {
        throw PortableException("E_UNAVAILABLE", "Not available on Android")
    }

    // Archives

    @ReactMethod fun zipCreate(uri: String, promise: Promise) = run(promise, archive = true) {
        val id = UUID.randomUUID().toString()
        writers[id] = LibraryZipWriter(fileOf(uri))
        id
    }

    private fun writer(id: String) = writers[id] ?: throw PortableException("E_IO", "Unknown archive")

    @ReactMethod
    fun zipAddFile(id: String, name: String, source: String, compress: Boolean, promise: Promise) = run(promise, archive = true) {
        writer(id).addFile(name, fileOf(source), compress)
        null
    }

    @ReactMethod fun zipAddText(id: String, name: String, text: String, promise: Promise) = run(promise, archive = true) {
        writer(id).addText(name, text)
        null
    }

    @ReactMethod fun zipFinish(id: String, promise: Promise) = run(promise, archive = true) {
        val writer = writer(id)
        writers.remove(id)
        writer.finish()
        Uri.fromFile(writer.file).toString()
    }

    @ReactMethod fun zipCancel(id: String, promise: Promise) {
        writers[id]?.cancelled = true
        run(promise, archive = true) {
            writers.remove(id)?.abort()
            null
        }
    }

    @ReactMethod fun zipList(uri: String, maxEntries: Double, promise: Promise) = run(promise, archive = true) {
        LibraryZipReader.list(fileOf(uri), maxEntries.toInt())
    }

    @ReactMethod
    fun zipExtract(uri: String, root: String, items: ReadableArray, maxTotalBytes: Double, promise: Promise) = run(promise, archive = true) {
        val base = fileOf(root).canonicalFile
        val pairs = (0 until items.size()).map { index ->
            val item = items.getMap(index) ?: throw PortableException("E_INVALID", "Invalid item")
            val entry = item.getString("entry") ?: throw PortableException("E_INVALID", "Invalid item")
            val path = item.getString("path") ?: throw PortableException("E_INVALID", "Invalid item")
            val parts = path.split("/")
            if (parts.any { it.isEmpty() || it == "." || it == ".." } || path.contains("\\") || path.contains('\u0000')) {
                throw PortableException("E_INVALID", "Invalid path")
            }
            val target = File(base, path).canonicalFile
            if (!target.path.startsWith(base.path + File.separator)) throw PortableException("E_INVALID", "Invalid path")
            entry to target
        }
        val budget = maxTotalBytes.toLong()
        if (base.apply { mkdirs() }.usableSpace < budget + 50L * 1024 * 1024) {
            throw PortableException("E_FULL", "The storage is full")
        }
        LibraryZipReader.extract(fileOf(uri), pairs, budget)
        null
    }

    @ReactMethod fun stagePackage(source: String, stage: String, maxBytes: Double, promise: Promise) = run(promise, archive = true) {
        throw PortableException("E_UNAVAILABLE", "Import notebook packages inside a .zip on Android")
    }

    @ReactMethod fun freeBytes(uri: String, promise: Promise) = run(promise) {
        fileOf(uri).apply { mkdirs() }.usableSpace.toDouble()
    }

    override fun invalidate() {
        worker.shutdown()
        archiveWorker.shutdown()
        writers.values.forEach { it.abort() }
        writers.clear()
        super.invalidate()
    }
}
