package com.builderpro.opennotes.search

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import androidx.core.content.FileProvider
import java.io.File

/**
 * Serves copied selection images to the apps they are pasted into. Only the
 * cache folder in res/xml/clipboard_paths.xml is shared, read-only, and only
 * with apps the clipboard grants access to.
 */
class ClipboardFileProvider : FileProvider()

internal object SelectionClipboard {
    private const val FOLDER = "clipboard"

    private fun authority(context: Context) = "${context.packageName}.clipboard"

    /** Puts a PNG on the clipboard; the previous copied image is removed. */
    fun copyPng(context: Context, png: ByteArray, label: String) {
        val folder = File(context.cacheDir, FOLDER)
        if (!folder.isDirectory && !folder.mkdirs()) throw IllegalStateException("Cannot create the clipboard folder")
        folder.listFiles()?.forEach { it.delete() }
        val file = File(folder, "selection-${System.currentTimeMillis()}.png")
        file.writeBytes(png)
        val uri = FileProvider.getUriForFile(context, authority(context), file)
        val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        // newUri asks the provider for the MIME type, so the clip says image/png.
        clipboard.setPrimaryClip(ClipData.newUri(context.contentResolver, label, uri))
    }

    fun copyText(context: Context, text: String, label: String) {
        val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        clipboard.setPrimaryClip(ClipData.newPlainText(label, text))
    }
}
