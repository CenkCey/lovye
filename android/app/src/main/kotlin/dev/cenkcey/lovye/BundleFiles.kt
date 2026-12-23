package dev.cenkcey.lovye

import android.content.res.AssetManager
import android.net.Uri
import android.webkit.WebResourceResponse
import java.io.IOException

class BundleFiles(private val assets: AssetManager) {
    fun answer(url: Uri): WebResourceResponse? {
        if (!owns(url)) return null
        val path = url.path.orEmpty().trimStart('/')
        return try {
            val type = TYPES[path.substringAfterLast('.')] ?: "application/octet-stream"
            WebResourceResponse(type, if (type.startsWith("text/")) "utf-8" else null, assets.open("web/$path"))
        } catch (_: IOException) {
            WebResourceResponse("text/plain", "utf-8", 404, "Not Found", emptyMap(), "".byteInputStream())
        }
    }

    companion object {
        private const val HOST = "appassets.androidplatform.net"
        const val ORIGIN = "https://$HOST"
        private val TYPES = mapOf(
            "html" to "text/html",
            "js" to "text/javascript",
            "css" to "text/css",
            "json" to "application/json",
            "svg" to "image/svg+xml",
            "png" to "image/png",
            "webp" to "image/webp",
            "woff2" to "font/woff2",
            "wasm" to "application/wasm",
        )

        fun owns(url: Uri) = url.scheme == "https" && url.host == HOST
    }
}
