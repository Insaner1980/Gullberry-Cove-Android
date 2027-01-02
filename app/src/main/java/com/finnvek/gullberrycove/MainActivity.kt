package com.finnvek.gullberrycove

import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.res.Configuration
import android.graphics.BitmapFactory
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.util.Base64
import android.view.WindowManager
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.addCallback
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.FileProvider
import androidx.core.net.toUri
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import java.io.ByteArrayInputStream
import java.io.File
import kotlin.concurrent.thread
import kotlin.math.roundToInt
import org.json.JSONObject

internal const val ORIGIN = "https://appassets.androidplatform.net"
internal const val GAME = "$ORIGIN/assets/index.html"
private const val PRIVACY_POLICY = "https://finnvek.com/privacy/gullberry-cove/"

class MainActivity : ComponentActivity() {
    internal lateinit var web: WebView
        private set
    private var bridge: JavaScriptReplyProxy? = null
    private var foreground = false
    private lateinit var store: Store
    private lateinit var rewards: Rewards

    private fun publish() {
        send(
            JSONObject().put("status", store.status).put("price", store.price)
                .put("canRestore", !BuildConfig.TEST_ADS)
                .put("breakReady", rewards.breakReady)
                .put("privacy", rewards.privacy).put("ready", rewards.ready)
        )
        pauseGame()
    }
    private var exportId: String? = null
    private var pendingPhoto: File? = null
    private val createDocument = registerForActivityResult(ActivityResultContracts.CreateDocument("image/jpeg")) { uri ->
        val file = pendingPhoto ?: return@registerForActivityResult photoResult("failed")
        pendingPhoto = null
        if (uri == null) {
            file.delete()
            photoResult("cancelled")
        } else {
            thread {
                val written = runCatching {
                    require(uri.scheme == "content")
                    file.inputStream().use { input ->
                        checkNotNull(contentResolver.openOutputStream(uri)).use { input.copyTo(it) }
                    }
                }.isSuccess
                file.delete()
                runOnUiThread { photoResult(if (written) "saved" else "failed") }
            }
        }
    }

    private fun photoResult(result: String) {
        val id = exportId ?: return
        exportId = null
        send(JSONObject().put("id", id).put("photo", result))
        pauseGame()
    }

    private fun export(id: String, data: String, share: Boolean) {
        if (exportId != null || !foreground || rewards.overlay) {
            send(JSONObject().put("id", id).put("photo", "failed"))
            return
        }
        exportId = id
        val bytes = runCatching {
            require(data.length in 4..4_194_304)
            val bytes = Base64.decode(data, Base64.NO_WRAP)
            val info = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            BitmapFactory.decodeByteArray(bytes, 0, bytes.size, info)
            require(info.outMimeType == "image/jpeg" && info.outWidth == 1672 && info.outHeight == 941)
            bytes
        }.getOrNull() ?: return photoResult("failed")
        pauseGame()
        if (share) {
            thread {
                val intent = runCatching {
                    val directory = File(cacheDir, "postcard").apply { mkdirs() }
                    val file = File.createTempFile("Gullberry-Cove-", ".jpg", directory)
                    file.writeBytes(bytes)
                    directory.listFiles()?.filter { it.lastModified() < System.currentTimeMillis() - 86_400_000 }
                        ?.forEach { it.delete() }
                    val uri = FileProvider.getUriForFile(this, "$packageName.postcard", file)
                    Intent.createChooser(
                        Intent(Intent.ACTION_SEND).apply {
                            type = "image/jpeg"
                            putExtra(Intent.EXTRA_STREAM, uri)
                            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                        },
                        null
                    )
                }
                runOnUiThread {
                    val opened = foreground && runCatching { startActivity(intent.getOrThrow()) }.isSuccess
                    photoResult(if (opened) "chooser" else "failed")
                }
            }
            return
        }
        // The system can recreate this activity while the document picker is open.
        thread {
            val file = runCatching { File.createTempFile("pending-", ".jpg", cacheDir) }.getOrNull()
            val written = file != null && runCatching { file.writeBytes(bytes) }.isSuccess
            runOnUiThread {
                if (written && foreground) {
                    pendingPhoto = file
                    if (runCatching { createDocument.launch("Gullberry-Cove.jpg") }.isSuccess) return@runOnUiThread
                    pendingPhoto = null
                }
                file?.delete()
                photoResult("failed")
            }
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        pendingPhoto?.let {
            outState.putString("pendingPhoto", it.name)
            outState.putString("exportId", exportId)
        }
    }

    private fun send(message: JSONObject) {
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            bridge?.postMessage(message.toString())
        }
    }

    private fun pauseGame() {
        send(JSONObject().put("paused", !foreground || exportId != null || rewards.overlay || store.status == "checkout"))
    }

    private fun receive(raw: String, reply: JavaScriptReplyProxy) {
        if (raw.length > 4_194_400) return
        val message = runCatching { JSONObject(raw) }.getOrNull() ?: return
        val action = message.opt("action") as? String ?: return
        if (action == "ready" && message.length() == 1) {
            bridge = reply
            rewards.screen(false)
            return
        }
        if (reply !== bridge) return
        if (action == "photo" || action == "share") {
            val id = message.opt("id") as? String ?: return
            if (message.length() == 3 && id.length == 36) export(id, message.opt("jpeg") as? String ?: return, action == "share")
            return
        }
        if (!foreground) return
        when (message.length()) {
            1 -> handleAction(action)
            2 -> handleGameEvent(action, message)
        }
    }

    private fun handleAction(action: String) {
        when (action) {
            "board" -> rewards.screen(false)
            "prepare", "clear" -> rewards.prepare(action == "prepare")
            "restore" -> if (!rewards.overlay && store.status != "checkout") store.refresh()
            "buy" -> if (!rewards.overlay && store.price != null) store.buy()
            "privacy" -> rewards.privacyOptions()
        }
    }

    private fun handleGameEvent(action: String, message: JSONObject) {
        when (action) {
            "island" -> (message.opt("level") as? Int)?.let { rewards.screen(true, it) }
            "won" -> (message.opt("level") as? Int)?.let(rewards::won)
            "break" -> (message.opt("id") as? Int)?.takeIf { it > 0 }?.let(rewards::showBreak)
            "show" -> (message.opt("id") as? Int)?.takeIf { it > 0 }?.let(rewards::show)
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        pendingPhoto = savedInstanceState?.getString("pendingPhoto")?.let { File(cacheDir, it) }
        exportId = savedInstanceState?.getString("exportId")
        val bars = SystemBarStyle.dark(Color.TRANSPARENT)
        enableEdgeToEdge(statusBarStyle = bars, navigationBarStyle = bars)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            window.attributes = window.attributes.apply {
                layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
            }
        }
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
        store = Store(this) { rewards.update() }
        rewards = Rewards(this, { store.status == "free" }, ::publish) { id, outcome ->
            send(JSONObject().put("id", id).put("reward", outcome))
        }
        web = WebView(this)
        val frame = FrameLayout(this).also { it.addView(web) }
        setContentView(frame)
        ViewCompat.setOnApplyWindowInsetsListener(frame) { _, insets ->
            val safe = insets.getInsets(WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.systemGestures())
            val density = resources.displayMetrics.density
            // Samsung can report a zero-height bar for several seconds after rotation.
            // Keep the known portrait clearance so a later inset cannot move a tile mid-tap.
            val navigation = insets.getInsetsIgnoringVisibility(WindowInsetsCompat.Type.navigationBars())
            navigationBottom = maxOf(navigationBottom, (navigation.bottom / density).roundToInt())
            safeEdges = listOf(safe.top, safe.right, safe.bottom, safe.left).map { (it / density).roundToInt() }
            applyEdges()
            WindowInsetsCompat.CONSUMED
        }
        web.settings.apply {
            allowFileAccess = false
            allowContentAccess = false
            javaScriptEnabled = true
            domStorageEnabled = true
            blockNetworkLoads = true
            textZoom = (resources.configuration.fontScale * 100).roundToInt()
        }
        val loader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()
        web.webViewClient = object : WebViewClient() {
            override fun onPageFinished(view: WebView, url: String) {
                if (url == GAME) applyEdges()
            }

            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                bridge = null
                frame.removeView(view)
                recreate()
                return true
            }

            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                if (!foreground || view.url != GAME || !request.isForMainFrame) return true
                if (request.isRedirect || request.method != "GET") return true
                // Retry and Start over reload the exact bundled game document.
                if (request.url.toString() == GAME) return false
                if (request.url.toString() == PRIVACY_POLICY) {
                    try {
                        startActivity(Intent(Intent.ACTION_VIEW, PRIVACY_POLICY.toUri()).addCategory(Intent.CATEGORY_BROWSABLE))
                    } catch (_: ActivityNotFoundException) {
                        Toast.makeText(this@MainActivity, PRIVACY_POLICY, Toast.LENGTH_LONG).show()
                    }
                }
                return true
            }
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse {
                val url = request.url
                val localAsset = url.toString().startsWith("$ORIGIN/assets/") && ".." !in url.path.orEmpty().split('/')
                val permittedFrame = !request.isForMainFrame || url.toString() == GAME
                if (localAsset && request.method == "GET" && permittedFrame) {
                    val response = loader.shouldInterceptRequest(url)
                    if (response?.data != null) return response
                }
                return WebResourceResponse("text/plain", "UTF-8", 404, "Not found", emptyMap(), ByteArrayInputStream(byteArrayOf()))
            }
        }
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(web, "Cove", setOf(ORIGIN)) { _, message, origin, main, reply ->
                if (main && origin == ORIGIN.toUri() && message.type == androidx.webkit.WebMessageCompat.TYPE_STRING) {
                    message.data?.let { receive(it, reply) }
                }
            }
        }
        onBackPressedDispatcher.addCallback(this) {
            web.evaluateJavascript("window.coveBack?.()") { handled -> if (handled != "true") finish() }
        }
        web.loadUrl(GAME)
    }

    private var safeEdges = listOf(0, 0, 0, 0)
    private var navigationBottom = 0

    private fun applyEdges() {
        val css = listOf("t", "r", "b", "l").mapIndexed { index, side ->
            "document.documentElement?.style.setProperty('--safe-$side','${safeEdges[index]}px')"
        }
        val navigation = "document.documentElement?.style.setProperty('--nav-b','${navigationBottom}px')"
        web.evaluateJavascript((css + navigation).joinToString(";"), null)
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) {
            WindowCompat.getInsetsController(window, window.decorView).apply {
                systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                hide(WindowInsetsCompat.Type.systemBars())
            }
        }
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        web.settings.textZoom = (newConfig.fontScale * 100).roundToInt()
    }

    override fun onResume() {
        super.onResume()
        foreground = true
        web.onResume()
        store.refresh()
        rewards.resume(true)
    }

    override fun onPause() {
        foreground = false
        rewards.resume(false)
        web.onPause()
        super.onPause()
    }

    override fun onDestroy() {
        bridge = null
        rewards.close()
        store.close()
        (web.parent as? FrameLayout)?.removeView(web)
        web.destroy()
        super.onDestroy()
    }
}
