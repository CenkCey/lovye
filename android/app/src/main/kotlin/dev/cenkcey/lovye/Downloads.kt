package dev.cenkcey.lovye

import android.content.ContentValues
import android.content.Context
import android.net.Uri
import android.os.Environment
import android.provider.MediaStore.Downloads as Shelf
import android.util.Base64
import java.io.OutputStream
import java.util.UUID

class Downloads(private val context: Context) {
    private class Transfer(val file: Uri, val stream: OutputStream)

    private val resolver = context.contentResolver
    private val transfers = mutableMapOf<String, Transfer>()

    fun begin(name: String): String {
        val entry = ContentValues().apply {
            put(Shelf.DISPLAY_NAME, name.replace('/', '-').ifBlank { "dosya" })
            put(Shelf.RELATIVE_PATH, "${Environment.DIRECTORY_DOWNLOADS}/Lövye")
            put(Shelf.IS_PENDING, 1)
        }
        val file = resolver.insert(Shelf.EXTERNAL_CONTENT_URI, entry) ?: fail()
        val stream = resolver.openOutputStream(file) ?: fail()
        return UUID.randomUUID().toString().also { transfers[it] = Transfer(file, stream) }
    }

    fun add(id: String, data: String) = (transfers[id] ?: fail()).stream.write(Base64.decode(data, Base64.DEFAULT))

    fun finish(id: String) {
        val transfer = transfers.remove(id) ?: fail()
        transfer.stream.close()
        resolver.update(transfer.file, ContentValues().apply { put(Shelf.IS_PENDING, 0) }, null, null)
    }

    fun cancel(id: String) {
        val transfer = transfers.remove(id) ?: return
        transfer.stream.close()
        resolver.delete(transfer.file, null, null)
    }

    private fun fail(): Nothing = error(context.getString(R.string.transfer_failed))
}
