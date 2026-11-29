package ru.mymax.mod

import android.Manifest
import android.annotation.SuppressLint
import android.app.DownloadManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.os.Environment
import android.util.Base64
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.URLUtil
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import java.io.File
import java.io.FileInputStream
import java.io.FilterInputStream
import java.io.InputStream
import android.view.View
import android.widget.FrameLayout
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.webkit.Profile
import androidx.webkit.ProfileStore
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONArray
import org.json.JSONObject

class MainActivity : AppCompatActivity() {

    private lateinit var rootContainer: FrameLayout
    private lateinit var webView: WebView
    private val profileWebViews = mutableMapOf<String, WebView>()
    private var filePathCallback: ValueCallback<Array<Uri>>? = null
    private var pendingPermissionRequest: PermissionRequest? = null
    private var modScript: String = ""
    private var docStartSupported: Boolean = false
    private var multiProfileSupported: Boolean = false
    private var activeProfileId: String = Profile.DEFAULT_PROFILE_NAME
    private var activeProfile: Profile? = null

    private val accountsPrefs by lazy {
        getSharedPreferences("mymax_accounts_prefs", Context.MODE_PRIVATE)
    }

    // Все WebView-профили пишут в один общий пул @юзернеймов/баннеров — защищаем read-modify-write от гонок
    private val sharedProfilesLock = Any()

    private fun safeMediaKey(raw: String?): String {
        val k = (raw ?: "").replace(Regex("[^a-zA-Z0-9._-]"), "_").take(80)
        return if (k.isBlank() || k.contains("..") || k.startsWith(".")) "" else k
    }

    // Ограничивает поток N байтами — нужно для ответов 206 Partial Content
    private class BoundedInputStream(src: InputStream, private var remaining: Long) : FilterInputStream(src) {
        override fun read(): Int {
            if (remaining <= 0) return -1
            val b = super.read()
            if (b >= 0) remaining--
            return b
        }

        override fun read(b: ByteArray, off: Int, len: Int): Int {
            if (remaining <= 0) return -1
            val n = super.read(b, off, minOf(len.toLong(), remaining).toInt())
            if (n > 0) remaining -= n
            return n
        }
    }

    private data class SavedAccount(
        val id: String,
        var label: String,
        var username: String,
        val createdAt: Long
    )

    private fun loadAccountsState(): Triple<String, Int, MutableList<SavedAccount>> {
        val raw = accountsPrefs.getString("accounts_json", null)
        val list = mutableListOf<SavedAccount>()
        var activeId = Profile.DEFAULT_PROFILE_NAME
        var nextSeq = 2

        if (!raw.isNullOrBlank()) {
            runCatching {
                val obj = JSONObject(raw)
                activeId = obj.optString("activeId", Profile.DEFAULT_PROFILE_NAME)
                    .ifBlank { Profile.DEFAULT_PROFILE_NAME }
                nextSeq = obj.optInt("nextSeq", 2).coerceAtLeast(2)
                val arr = obj.optJSONArray("accounts") ?: JSONArray()
                for (i in 0 until arr.length()) {
                    val item = arr.optJSONObject(i) ?: continue
                    val id = item.optString("id", "").trim()
                    if (id.isNotEmpty()) {
                        list.add(
                            SavedAccount(
                                id = id,
                                label = item.optString("label", "Аккаунт ${i + 1}"),
                                username = item.optString("username", ""),
                                createdAt = item.optLong("createdAt", System.currentTimeMillis())
                            )
                        )
                    }
                }
            }
        }

        if (list.none { it.id == Profile.DEFAULT_PROFILE_NAME }) {
            list.add(
                0,
                SavedAccount(
                    id = Profile.DEFAULT_PROFILE_NAME,
                    label = "Основной аккаунт",
                    username = "",
                    createdAt = System.currentTimeMillis()
                )
            )
        }
        if (list.none { it.id == activeId }) {
            activeId = list.first().id
        }
        return Triple(activeId, nextSeq, list)
    }

    private fun saveAccountsState(activeId: String, nextSeq: Int, list: List<SavedAccount>) {
        val arr = JSONArray()
        for (acc in list) {
            arr.put(
                JSONObject().apply {
                    put("id", acc.id)
                    put("label", acc.label)
                    put("username", acc.username)
                    put("createdAt", acc.createdAt)
                }
            )
        }
        val root = JSONObject().apply {
            put("activeId", activeId)
            put("nextSeq", nextSeq)
            put("accounts", arr)
        }
        accountsPrefs.edit().putString("accounts_json", root.toString()).apply()
    }

    private fun activeCookieManager(profileId: String = activeProfileId): CookieManager {
        return if (multiProfileSupported) {
            runCatching { ProfileStore.getInstance().getProfile(profileId)?.cookieManager }.getOrNull()
                ?: activeProfile?.cookieManager
                ?: CookieManager.getInstance()
        } else {
            CookieManager.getInstance()
        }
    }

    private fun sanitizeLang(raw: String?, def: String): String {
        val v = (raw ?: "").trim()
        return if (v == "auto" || Regex("^[a-zA-Z]{2,3}(-[a-zA-Z]{2,4})?$").matches(v)) v else def
    }

    private fun httpGetText(url: String): String {
        val conn = java.net.URL(url).openConnection() as java.net.HttpURLConnection
        conn.connectTimeout = 8000
        conn.readTimeout = 10000
        conn.requestMethod = "GET"
        conn.setRequestProperty("User-Agent", "Mozilla/5.0")
        try {
            if (conn.responseCode !in 200..299) throw java.io.IOException("HTTP ${conn.responseCode}")
            return conn.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
        } finally {
            conn.disconnect()
        }
    }

    // Перевод через бесплатные эндпоинты без ключа: сначала Google gtx, затем MyMemory как запасной
    private fun translateBlocking(text: String, from: String, to: String): JSONObject {
        if (text.isBlank()) throw java.io.IOException("empty")
        val q = java.net.URLEncoder.encode(text, "UTF-8")
        try {
            val body = httpGetText("https://translate.googleapis.com/translate_a/single?client=gtx&sl=$from&tl=$to&dt=t&q=$q")
            val root = JSONArray(body)
            val segs = root.optJSONArray(0)
            val sb = StringBuilder()
            if (segs != null) {
                for (i in 0 until segs.length()) {
                    sb.append(segs.optJSONArray(i)?.optString(0, "") ?: "")
                }
            }
            if (sb.isNotEmpty()) {
                return JSONObject().put("ok", true).put("text", sb.toString()).put("detected", root.optString(2, ""))
            }
        } catch (_: Throwable) {
        }
        val pair = (if (from == "auto") "Autodetect" else from) + "|" + to
        val body = httpGetText("https://api.mymemory.translated.net/get?q=$q&langpair=" + java.net.URLEncoder.encode(pair, "UTF-8"))
        val t = JSONObject(body).optJSONObject("responseData")?.optString("translatedText", "").orEmpty()
        if (t.isBlank()) throw java.io.IOException("empty")
        return JSONObject().put("ok", true).put("text", t).put("detected", "")
    }

    inner class AccountBridge(private val ownerProfileId: String) {
        // Асинхронный перевод: не блокирует JS-поток страницы, ответ приходит в window.__mymaxTrResult
        @JavascriptInterface
        fun translateAsync(reqId: String?, text: String?, from: String?, to: String?) {
            val id = (reqId ?: "").replace(Regex("[^a-zA-Z0-9_]"), "")
            if (id.isEmpty()) return
            val src = (text ?: "").take(3000)
            val sl = sanitizeLang(from, "auto")
            val tl = sanitizeLang(to, "en").let { if (it == "auto") "en" else it }
            Thread {
                val result = try {
                    translateBlocking(src, sl, tl)
                } catch (e: Throwable) {
                    JSONObject().put("ok", false).put("error", e.message ?: "error")
                }
                val js = "window.__mymaxTrResult&&window.__mymaxTrResult(" +
                    JSONObject.quote(id) + "," + JSONObject.quote(result.toString()) + ");"
                runOnUiThread {
                    (profileWebViews[ownerProfileId] ?: webView).evaluateJavascript(js, null)
                }
            }.start()
        }

        @JavascriptInterface
        fun isMultiProfileSupported(): Boolean = multiProfileSupported

        @JavascriptInterface
        fun getAccountsJson(): String {
            val (activeId, _, list) = loadAccountsState()
            val arr = JSONArray()
            for (acc in list) {
                arr.put(
                    JSONObject().apply {
                        put("id", acc.id)
                        put("label", acc.label)
                        put("username", acc.username)
                        put("isDefault", acc.id == Profile.DEFAULT_PROFILE_NAME)
                        put("isActive", acc.id == activeId)
                    }
                )
            }
            return JSONObject().apply {
                put("activeId", activeId)
                put("multiProfileSupported", multiProfileSupported)
                put("accounts", arr)
            }.toString()
        }

        @JavascriptInterface
        fun addAccount(): String {
            if (!multiProfileSupported) {
                return JSONObject().apply {
                    put("ok", false)
                    put("error", "Обновите Android System WebView в Google Play")
                }.toString()
            }
            val (_, nextSeq, list) = loadAccountsState()
            val newId = "acc_$nextSeq"
            val newAcc = SavedAccount(
                id = newId,
                label = "Аккаунт ${list.size + 1}",
                username = "",
                createdAt = System.currentTimeMillis()
            )
            list.add(newAcc)
            saveAccountsState(newId, nextSeq + 1, list)
            runOnUiThread { switchToProfile(newId) }
            return JSONObject().apply {
                put("ok", true)
                put("id", newId)
            }.toString()
        }

        @JavascriptInterface
        fun switchAccount(accountId: String): Boolean {
            if (!multiProfileSupported) return false
            val (activeId, nextSeq, list) = loadAccountsState()
            if (list.none { it.id == accountId }) return false
            if (accountId == activeId) return true
            saveAccountsState(accountId, nextSeq, list)
            runOnUiThread { switchToProfile(accountId) }
            return true
        }

        @JavascriptInterface
        fun deleteAccount(accountId: String): Boolean {
            if (!multiProfileSupported || accountId == Profile.DEFAULT_PROFILE_NAME) return false
            val (activeId, nextSeq, list) = loadAccountsState()
            if (accountId == activeId || list.size <= 1) return false
            val removed = list.removeAll { it.id == accountId }
            if (!removed) return false
            saveAccountsState(activeId, nextSeq, list)
            runOnUiThread {
                profileWebViews.remove(accountId)?.let { cachedWv ->
                    cachedWv.stopLoading()
                    runCatching { cachedWv.removeJavascriptInterface("MyMAXAndroidBridge") }
                    rootContainer.removeView(cachedWv)
                    cachedWv.destroy()
                }
                runCatching { ProfileStore.getInstance().deleteProfile(accountId) }
            }
            return true
        }

        @JavascriptInterface
        fun updateCurrentAccountMeta(label: String?, username: String?) {
            val cleanLabel = label?.trim().orEmpty()
            val cleanUser = username?.trim()?.removePrefix("@").orEmpty()
            if (cleanLabel.isEmpty() && cleanUser.isEmpty()) return

            val (activeId, nextSeq, list) = loadAccountsState()
            val target = list.firstOrNull { it.id == ownerProfileId } ?: return
            var changed = false
            if (cleanLabel.isNotEmpty() && cleanLabel != "Мой профиль" && cleanLabel != "Чат MAX" && target.label != cleanLabel) {
                target.label = cleanLabel.take(40)
                changed = true
            }
            if (target.username != cleanUser && cleanUser.isNotEmpty()) {
                target.username = cleanUser.take(32)
                changed = true
            }
            if (changed) {
                saveAccountsState(activeId, nextSeq, list)
            }
        }

        @JavascriptInterface
        fun getSharedThemeJson(): String {
            return accountsPrefs.getString("shared_theme_json", "{}") ?: "{}"
        }

        @JavascriptInterface
        fun saveSharedThemeJson(json: String?) {
            if (!json.isNullOrBlank()) {
                accountsPrefs.edit().putString("shared_theme_json", json).apply()
            }
        }

        @JavascriptInterface
        fun getSharedProfilesJson(): String {
            return accountsPrefs.getString("shared_profiles_json", "{}") ?: "{}"
        }

        // Старый вариант: полная замена пула (оставлен для совместимости со старым скриптом)
        @JavascriptInterface
        fun saveSharedProfilesJson(json: String?) {
            if (!json.isNullOrBlank()) {
                synchronized(sharedProfilesLock) {
                    accountsPrefs.edit().putString("shared_profiles_json", json).apply()
                }
            }
        }

        // Новый вариант: «дельта». Ключи со значением null удаляются, остальные заменяются, отсутствующие — сохраняются.
        // Так два аккаунта не затирают записи друг друга.
        @JavascriptInterface
        fun mergeSharedProfilesJson(json: String?) {
            if (json.isNullOrBlank()) return
            synchronized(sharedProfilesLock) {
                try {
                    val current = JSONObject(accountsPrefs.getString("shared_profiles_json", "{}") ?: "{}")
                    val delta = JSONObject(json)
                    val it = delta.keys()
                    while (it.hasNext()) {
                        val k = it.next()
                        if (delta.isNull(k)) current.remove(k) else current.put(k, delta.get(k))
                    }
                    accountsPrefs.edit().putString("shared_profiles_json", current.toString()).apply()
                } catch (_: Throwable) {
                }
            }
        }

        @JavascriptInterface
        fun deleteSharedMedia(key: String?) {
            val safeKey = safeMediaKey(key)
            if (safeKey.isEmpty()) return
            runCatching {
                val dir = File(filesDir, "shared_media")
                File(dir, safeKey).delete()
                File(dir, "$safeKey.mime").delete()
            }
        }

        @JavascriptInterface
        fun saveSharedMediaBase64(key: String?, mime: String?, b64: String?): String {
            if (b64.isNullOrBlank()) return ""
            return try {
                val safeKey = safeMediaKey(key ?: "media")
                if (safeKey.isEmpty()) return ""
                val dir = File(filesDir, "shared_media").apply { mkdirs() }
                val bytes = Base64.decode(b64, Base64.DEFAULT)
                // Пишем во временный файл и переименовываем: другой профиль не прочитает наполовину записанный баннер
                val tmp = File(dir, "$safeKey.tmp")
                tmp.writeBytes(bytes)
                val target = File(dir, safeKey)
                if (!tmp.renameTo(target)) {
                    target.writeBytes(bytes)
                    tmp.delete()
                }
                val cleanMime = (mime ?: "application/octet-stream").trim().ifBlank { "application/octet-stream" }
                File(dir, "$safeKey.mime").writeText(cleanMime)
                "https://mymax-media.local/$safeKey?t=${System.currentTimeMillis()}"
            } catch (_: Throwable) {
                ""
            }
        }
    }

    private val fileChooserLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val callback = filePathCallback ?: return@registerForActivityResult
        filePathCallback = null

        if (result.resultCode != RESULT_OK || result.data == null) {
            callback.onReceiveValue(null)
            return@registerForActivityResult
        }

        val data = result.data!!
        val uris = mutableListOf<Uri>()
        data.clipData?.let { clip ->
            for (i in 0 until clip.itemCount) {
                clip.getItemAt(i)?.uri?.let { uris.add(it) }
            }
        }
        data.data?.let { uris.add(it) }
        callback.onReceiveValue(if (uris.isEmpty()) null else uris.toTypedArray())
    }

    private val mediaPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { grants ->
        val req = pendingPermissionRequest ?: return@registerForActivityResult
        pendingPermissionRequest = null
        val allGranted = grants.values.all { it }
        if (allGranted) {
            req.grant(req.resources)
        } else {
            req.deny()
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        WindowCompat.setDecorFitsSystemWindows(window, false)
        window.statusBarColor = Color.parseColor("#000000")
        window.navigationBarColor = Color.parseColor("#000000")

        modScript = runCatching {
            assets.open("mymax-mod.js").bufferedReader(Charsets.UTF_8).use { it.readText() }
        }.getOrDefault("")

        val (initialProfileId, _, _) = loadAccountsState()
        activeProfileId = initialProfileId
        multiProfileSupported = WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)

        rootContainer = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#000000"))
        }

        webView = createConfiguredWebView(activeProfileId)
        profileWebViews[activeProfileId] = webView

        rootContainer.addView(
            webView,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        )
        setContentView(rootContainer)

        WindowInsetsControllerCompat(window, rootContainer).apply {
            isAppearanceLightStatusBars = false
            isAppearanceLightNavigationBars = false
        }

        ViewCompat.setOnApplyWindowInsetsListener(rootContainer) { view, windowInsets ->
            val insets = windowInsets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.ime()
            )
            view.setPadding(insets.left, insets.top, insets.right, insets.bottom)
            WindowInsetsCompat.CONSUMED
        }

        setupBackNavigation()

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState)
        } else {
            webView.loadUrl("https://web.max.ru/")
        }
    }

    private fun switchToProfile(targetProfileId: String) {
        if (!::rootContainer.isInitialized) return
        runCatching { activeCookieManager(activeProfileId).flush() }

        activeProfileId = targetProfileId
        if (multiProfileSupported) {
            activeProfile = ProfileStore.getInstance().getOrCreateProfile(targetProfileId)
        }

        for ((id, wv) in profileWebViews) {
            if (id != targetProfileId) {
                wv.visibility = View.GONE
                wv.evaluateJavascript("window.__mymaxBackgroundProfile=true;", null)
            }
        }

        val existing = profileWebViews[targetProfileId]
        if (existing != null) {
            webView = existing
            existing.visibility = View.VISIBLE
            existing.onResume()
            existing.requestFocus()
            existing.evaluateJavascript(
                "window.__mymaxBackgroundProfile=false;try{window.dispatchEvent(new Event('focus'));document.dispatchEvent(new MouseEvent('mousemove',{bubbles:true,clientX:14,clientY:14}));if(typeof restorePersistedDeletedMessages==='function')restorePersistedDeletedMessages();}catch{}",
                null
            )
            return
        }

        val freshWv = createConfiguredWebView(targetProfileId)
        profileWebViews[targetProfileId] = freshWv
        webView = freshWv
        rootContainer.addView(
            freshWv,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        )
        freshWv.visibility = View.VISIBLE
        freshWv.requestFocus()
        freshWv.loadUrl("https://web.max.ru/")
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun createConfiguredWebView(profileId: String): WebView {
        val wv = WebView(this).apply {
            setBackgroundColor(Color.parseColor("#000000"))
            isFocusable = true
            isFocusableInTouchMode = true
            requestFocus()
        }

        if (multiProfileSupported) {
            activeProfile = ProfileStore.getInstance().getOrCreateProfile(profileId)
            WebViewCompat.setProfile(wv, profileId)
        } else {
            activeProfile = null
        }

        val cookieManager = activeCookieManager(profileId)
        cookieManager.setAcceptCookie(true)
        cookieManager.setAcceptThirdPartyCookies(wv, true)

        wv.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            allowFileAccess = true
            allowContentAccess = true
            mediaPlaybackRequiresUserGesture = false
            useWideViewPort = true
            loadWithOverviewMode = true
            textZoom = 100
            builtInZoomControls = false
            displayZoomControls = false
            mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
            cacheMode = WebSettings.LOAD_DEFAULT
            userAgentString = userAgentString.replace("; wv", "")
        }

        wv.addJavascriptInterface(AccountBridge(profileId), "MyMAXAndroidBridge")

        docStartSupported = modScript.isNotEmpty() &&
            WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)

        if (docStartSupported) {
            WebViewCompat.addDocumentStartJavaScript(
                wv,
                modScript,
                setOf("https://web.max.ru", "https://*.max.ru")
            )
        }

        wv.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView?,
                request: WebResourceRequest?
            ): WebResourceResponse? {
                val uri = request?.url ?: return super.shouldInterceptRequest(view, request)
                if (uri.host == "mymax-media.local") {
                    val seg = safeMediaKey(uri.lastPathSegment)
                    if (seg.isNotEmpty()) {
                        val dir = File(filesDir, "shared_media")
                        val file = File(dir, seg)
                        if (file.isFile) {
                            val mimeFile = File(dir, "$seg.mime")
                            val mime = if (mimeFile.isFile) mimeFile.readText().trim().ifBlank { "image/gif" } else "image/gif"
                            val total = file.length()
                            val headers = mutableMapOf(
                                "Access-Control-Allow-Origin" to "*",
                                "Cache-Control" to "no-cache",
                                "Accept-Ranges" to "bytes"
                            )
                            // Видео-баннеры: без поддержки Range (206) Chromium не умеет перематывать поток, и loop/перемотка ломаются
                            val rangeHeader = request.requestHeaders?.entries
                                ?.firstOrNull { it.key.equals("Range", ignoreCase = true) }?.value
                            val rm = rangeHeader?.let { Regex("bytes=(\\d*)-(\\d*)").find(it) }
                            if (rm != null && total > 0) {
                                val startStr = rm.groupValues[1]
                                val endStr = rm.groupValues[2]
                                val start: Long
                                val end: Long
                                if (startStr.isEmpty()) {
                                    val suffix = endStr.toLongOrNull() ?: 0L
                                    start = (total - suffix).coerceAtLeast(0L)
                                    end = total - 1
                                } else {
                                    start = startStr.toLongOrNull() ?: 0L
                                    end = if (endStr.isEmpty()) total - 1 else minOf(endStr.toLongOrNull() ?: (total - 1), total - 1)
                                }
                                if (start > end || start >= total) {
                                    headers["Content-Range"] = "bytes */$total"
                                    return WebResourceResponse(
                                        mime, null, 416, "Requested Range Not Satisfiable", headers,
                                        java.io.ByteArrayInputStream(ByteArray(0))
                                    )
                                }
                                val len = end - start + 1
                                headers["Content-Range"] = "bytes $start-$end/$total"
                                headers["Content-Length"] = len.toString()
                                val fis = FileInputStream(file)
                                fis.channel.position(start)
                                return WebResourceResponse(
                                    mime, null, 206, "Partial Content", headers,
                                    BoundedInputStream(fis, len)
                                )
                            }
                            headers["Content-Length"] = total.toString()
                            return WebResourceResponse(mime, null, 200, "OK", headers, FileInputStream(file))
                        }
                    }
                }
                return super.shouldInterceptRequest(view, request)
            }

            override fun onPageStarted(view: WebView?, url: String?, favicon: android.graphics.Bitmap?) {
                super.onPageStarted(view, url, favicon)
                if (!docStartSupported && modScript.isNotEmpty() && url?.contains("max.ru") == true) {
                    view?.evaluateJavascript(modScript, null)
                }
            }

            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val uri = request?.url ?: return false
                val host = uri.host?.lowercase().orEmpty()
                val inApp = host.endsWith("max.ru") ||
                    host.endsWith("oneme.ru") ||
                    host.endsWith("vk.ru") ||
                    host.endsWith("vk.com")

                if (inApp || uri.scheme == "blob" || uri.scheme == "data") {
                    return false
                }

                runCatching {
                    startActivity(Intent(Intent.ACTION_VIEW, uri))
                }
                return true
            }
        }

        wv.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                webView: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>?,
                fileChooserParams: FileChooserParams?
            ): Boolean {
                this@MainActivity.filePathCallback?.onReceiveValue(null)
                this@MainActivity.filePathCallback = filePathCallback

                val acceptTypes = fileChooserParams?.acceptTypes
                    ?.filter { it.isNotBlank() }
                    ?.toTypedArray()
                    ?: arrayOf("*/*")

                val contentIntent = Intent(Intent.ACTION_GET_CONTENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = if (acceptTypes.size == 1) acceptTypes[0] else "*/*"
                    if (acceptTypes.size > 1) {
                        putExtra(Intent.EXTRA_MIME_TYPES, acceptTypes)
                    }
                    if (fileChooserParams?.mode == FileChooserParams.MODE_OPEN_MULTIPLE) {
                        putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
                    }
                }

                return try {
                    fileChooserLauncher.launch(Intent.createChooser(contentIntent, "Выберите файл"))
                    true
                } catch (_: Exception) {
                    this@MainActivity.filePathCallback = null
                    false
                }
            }

            override fun onPermissionRequest(request: PermissionRequest?) {
                if (request == null) return
                val needed = mutableListOf<String>()
                if (request.resources.contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE) &&
                    ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED
                ) {
                    needed.add(Manifest.permission.CAMERA)
                }
                if (request.resources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE) &&
                    ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED
                ) {
                    needed.add(Manifest.permission.RECORD_AUDIO)
                }

                if (needed.isEmpty()) {
                    request.grant(request.resources)
                } else {
                    pendingPermissionRequest = request
                    mediaPermissionLauncher.launch(needed.toTypedArray())
                }
            }
        }

        wv.setDownloadListener { url, userAgent, contentDisposition, mimeType, _ ->
            if (url.startsWith("blob:") || url.startsWith("data:")) {
                Toast.makeText(this, "Сохранение этого файла не поддерживается напрямую", Toast.LENGTH_SHORT).show()
                return@setDownloadListener
            }
            runCatching {
                val request = DownloadManager.Request(Uri.parse(url)).apply {
                    setMimeType(mimeType)
                    addRequestHeader("Cookie", activeCookieManager().getCookie(url))
                    addRequestHeader("User-Agent", userAgent)
                    setTitle(URLUtil.guessFileName(url, contentDisposition, mimeType))
                    setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                    setDestinationInExternalPublicDir(
                        Environment.DIRECTORY_DOWNLOADS,
                        URLUtil.guessFileName(url, contentDisposition, mimeType)
                    )
                }
                val dm = getSystemService(DOWNLOAD_SERVICE) as DownloadManager
                dm.enqueue(request)
                Toast.makeText(this, "Загрузка началась...", Toast.LENGTH_SHORT).show()
            }
        }
        return wv
    }

    private fun setupBackNavigation() {
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) {
                    webView.goBack()
                } else {
                    moveTaskToBack(true)
                }
            }
        })
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        webView.saveState(outState)
    }

    override fun onPause() {
        super.onPause()
        for (id in profileWebViews.keys) {
            runCatching { activeCookieManager(id).flush() }
        }
        webView.onPause()
    }

    override fun onResume() {
        super.onResume()
        webView.onResume()
        webView.requestFocus()
    }

    override fun onDestroy() {
        for (id in profileWebViews.keys) {
            runCatching { activeCookieManager(id).flush() }
        }
        for (wv in profileWebViews.values) {
            runCatching { wv.destroy() }
        }
        profileWebViews.clear()
        super.onDestroy()
    }
}
