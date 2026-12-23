package dev.cenkcey.lovye

import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.view.View
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.view.WindowManager
import android.webkit.JsPromptResult
import android.webkit.RenderProcessGoneDetail
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.EditText
import android.widget.FrameLayout
import com.journeyapps.barcodescanner.ScanIntentResult
import com.journeyapps.barcodescanner.ScanOptions
import org.json.JSONObject

class HandheldActivity : Activity() {
    private lateinit var frame: FrameLayout
    private lateinit var web: WebView
    private lateinit var shell: Shell
    private var pendingLink: String? = null
    private var isReady = false
    private var isLoaded = false
    private var isTyping = false
    private var cutLeft = 0
    private var cutRight = 0
    private var onScanned: ((String?) -> Unit)? = null
    private var onFiles: ValueCallback<Array<Uri>>? = null

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        window.setDecorFitsSystemWindows(false)
        frame = FrameLayout(this)
        setContentView(frame)
        frame.setOnApplyWindowInsetsListener { _, insets -> arrange(insets) }
        shell = Shell(this)
        keepLink(intent)
        start()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        keepLink(intent)
        if (isReady) takeLink()?.let { run("window.lovyeOpen(${JSONObject.quote(it)})") }
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (!hasFocus) return
        window.insetsController?.apply {
            systemBarsBehavior = WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            hide(WindowInsets.Type.systemBars())
        }
    }

    override fun onDestroy() {
        web.destroy()
        super.onDestroy()
    }

    fun run(script: String) = web.evaluateJavascript(script, null)

    fun takeLink(): String? {
        isReady = true
        return pendingLink.also { pendingLink = null }
    }

    @Suppress("DEPRECATION")
    fun scan(done: (String?) -> Unit) {
        if (onScanned != null) return done(null)
        onScanned = done
        val options = ScanOptions()
            .setDesiredBarcodeFormats(ScanOptions.QR_CODE)
            .setPrompt(getString(R.string.scan_hint))
            .setBeepEnabled(false)
        startActivityForResult(options.createScanIntent(this), SCAN)
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(request: Int, result: Int, data: Intent?) {
        when (request) {
            SCAN -> {
                val code = ScanIntentResult.parseActivityResult(result, data).contents
                onScanned?.invoke(code?.takeIf { it.startsWith("lovye://") })
                onScanned = null
            }
            FILES -> {
                onFiles?.onReceiveValue(if (result == RESULT_OK) chosen(data) else null)
                onFiles = null
            }
        }
    }

    private fun chosen(data: Intent?): Array<Uri> {
        val clip = data?.clipData ?: return listOfNotNull(data?.data).toTypedArray()
        return Array(clip.itemCount) { clip.getItemAt(it).uri }
    }

    private fun keepLink(intent: Intent) {
        val isOld = intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0
        if (!isOld && intent.data?.scheme == "lovye") pendingLink = intent.dataString
        setIntent(Intent())
    }

    private fun arrange(insets: WindowInsets): WindowInsets {
        val keyboard = insets.getInsets(WindowInsets.Type.ime()).bottom
        val cutout = insets.getInsets(WindowInsets.Type.displayCutout())
        frame.setPadding(0, 0, 0, keyboard)
        if (isTyping && keyboard == 0) run("document.activeElement?.blur()")
        isTyping = keyboard > 0
        cutLeft = cutout.left
        cutRight = cutout.right
        tellCutout()
        return WindowInsets.CONSUMED
    }

    private fun tellCutout() {
        if (!isLoaded) return
        fun room(pixels: Int) = if (pixels == 0) 0 else (pixels / resources.displayMetrics.density).toInt() + CUTOUT_ROOM
        val side = if (cutRight > cutLeft) "right" else "left"
        run(
            """
            document.documentElement.dataset.island = '$side'
            document.documentElement.style.setProperty('--cut-left', '${room(cutLeft)}px')
            document.documentElement.style.setProperty('--cut-right', '${room(cutRight)}px')
            """.trimIndent(),
        )
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun start() {
        isReady = false
        isLoaded = false
        web = WebView(this)
        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false
            allowContentAccess = true
            mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
            textZoom = 100
        }
        web.setBackgroundColor(Color.TRANSPARENT)
        web.overScrollMode = View.OVER_SCROLL_NEVER
        web.isVerticalScrollBarEnabled = false
        web.isHorizontalScrollBarEnabled = false
        web.isHapticFeedbackEnabled = false
        web.webViewClient = Pages()
        web.webChromeClient = Dialogs()
        web.addJavascriptInterface(shell, "lovyeAndroid")
        frame.addView(web)
        web.requestFocus()
        web.loadUrl("${BundleFiles.ORIGIN}/index.html")
    }

    private inner class Pages : WebViewClient() {
        private val files = BundleFiles(assets)

        override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest) = files.answer(request.url)

        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = !BundleFiles.owns(request.url)

        override fun onPageFinished(view: WebView, url: String) {
            isLoaded = true
            tellCutout()
        }

        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
            frame.removeView(view)
            view.destroy()
            start()
            return true
        }
    }

    private inner class Dialogs : WebChromeClient() {
        override fun getDefaultVideoPoster(): Bitmap = Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888)

        override fun onJsPrompt(view: WebView, url: String, message: String, value: String?, result: JsPromptResult): Boolean {
            val field = EditText(this@HandheldActivity).apply {
                setText(value)
                isSingleLine = true
            }
            AlertDialog.Builder(this@HandheldActivity)
                .setTitle(message)
                .setView(field)
                .setPositiveButton(R.string.ok) { _, _ -> result.confirm(field.text.toString()) }
                .setNegativeButton(R.string.cancel) { _, _ -> result.cancel() }
                .setOnCancelListener { result.cancel() }
                .show()
            return true
        }

        @Suppress("DEPRECATION")
        override fun onShowFileChooser(view: WebView, done: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
            onFiles?.onReceiveValue(null)
            onFiles = done
            val pick = Intent(Intent.ACTION_GET_CONTENT)
                .addCategory(Intent.CATEGORY_OPENABLE)
                .setType("*/*")
                .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.mode == FileChooserParams.MODE_OPEN_MULTIPLE)
            startActivityForResult(pick, FILES)
            return true
        }
    }

    private companion object {
        const val SCAN = 1
        const val FILES = 2
        const val CUTOUT_ROOM = 12
    }
}
