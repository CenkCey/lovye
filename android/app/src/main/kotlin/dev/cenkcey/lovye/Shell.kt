package dev.cenkcey.lovye

import android.content.ClipData
import android.content.ClipboardManager
import android.hardware.biometrics.BiometricManager.Authenticators
import android.hardware.biometrics.BiometricPrompt
import android.os.Build
import android.os.CancellationSignal
import android.os.VibrationEffect
import android.os.Vibrator
import android.provider.Settings
import android.util.Log
import android.webkit.JavascriptInterface
import android.widget.Toast
import org.json.JSONObject

class Shell(private val screen: HandheldActivity) {
    private val vault = Vault(screen)
    private val downloads = Downloads(screen)
    private val clipboard = screen.getSystemService(ClipboardManager::class.java)
    private val vibrator = screen.getSystemService(Vibrator::class.java)

    @JavascriptInterface
    fun post(id: Int, message: String) {
        try {
            val body = JSONObject(message)
            handle(body.getString("name"), body) { reply(id, it, null) }
        } catch (problem: Exception) {
            reply(id, null, problem.message ?: problem.toString())
        }
    }

    private fun reply(id: Int, value: Any?, problem: String?) {
        val answer = value?.let { if (it is String) JSONObject.quote(it) else if (it == Unit) null else it.toString() }
        val reason = problem?.let { JSONObject.quote(it) }
        screen.runOnUiThread { screen.run("window.lovyeReply($id, $answer, $reason)") }
    }

    private fun handle(name: String, body: JSONObject, done: (Any?) -> Unit) {
        fun text(key: String): String = body.optString(key)

        when (name) {
            "read" -> done(vault.read(text("key")))
            "write" -> done(vault.write(text("key"), if (body.isNull("value")) null else text("value")))
            "file.begin" -> done(downloads.begin(text("file")))
            "file.add" -> done(downloads.add(text("id"), text("data")))
            "file.cancel" -> done(downloads.cancel(text("id")))
            "file.share" -> {
                downloads.finish(text("id"))
                screen.runOnUiThread { Toast.makeText(screen, R.string.saved, Toast.LENGTH_SHORT).show() }
                done(null)
            }
            "feel" -> done(feel(text("kind")))
            "log" -> done(Log.e("Lovye", text("text")))
            "device" -> done(Settings.Global.getString(screen.contentResolver, Settings.Global.DEVICE_NAME) ?: Build.MODEL)
            "link" -> screen.runOnUiThread { done(screen.takeLink()) }
            "scan" -> screen.runOnUiThread { screen.scan(done) }
            "unlock" -> screen.runOnUiThread { unlock(done) }
            "clipboard.read" -> screen.runOnUiThread {
                done(clipboard.primaryClip?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.coerceToText(screen)?.toString().orEmpty())
            }
            "clipboard.write" -> screen.runOnUiThread { done(clipboard.setPrimaryClip(ClipData.newPlainText("Lövye", text("text")))) }
            else -> error(screen.getString(R.string.unknown_request))
        }
    }

    private fun feel(kind: String) {
        val effect = when (kind) {
            "tick" -> VibrationEffect.EFFECT_TICK
            "press" -> VibrationEffect.EFFECT_CLICK
            "detent" -> VibrationEffect.EFFECT_HEAVY_CLICK
            else -> VibrationEffect.EFFECT_DOUBLE_CLICK
        }
        vibrator.vibrate(VibrationEffect.createPredefined(effect))
    }

    private fun unlock(done: (Any?) -> Unit) {
        val prompt = BiometricPrompt.Builder(screen)
            .setTitle(screen.getString(R.string.app_name))
            .setSubtitle(screen.getString(R.string.unlock_reason))
            .setAllowedAuthenticators(Authenticators.BIOMETRIC_WEAK or Authenticators.DEVICE_CREDENTIAL)
            .build()
        val answer = object : BiometricPrompt.AuthenticationCallback() {
            override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) = done(true)
            override fun onAuthenticationError(code: Int, reason: CharSequence) = done(false)
        }
        prompt.authenticate(CancellationSignal(), screen.mainExecutor, answer)
    }
}
