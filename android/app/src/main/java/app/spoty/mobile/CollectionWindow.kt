package app.spoty.mobile

import android.app.Activity
import android.app.Dialog
import android.net.Uri
import android.webkit.*
import android.widget.*
import androidx.webkit.ProfileStore
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONObject
import java.util.UUID

/** Separate WebView, no JavaScript bridge, no access to the application origin. */
class CollectionWindow(private val host: Activity) {
    private var dialog: Dialog? = null
    private var view: WebView? = null
    private var id = ""
    private var base = ""
    private var target = ""
    private val reader by lazy { host.assets.open("collection-reader.js").bufferedReader().use { it.readText() } }
    private fun destination(route: String): String {
        if (route == "/collection" && base == "https://open.spotify.com") return base + route
        require(Regex("/(collection/(tracks|artists|albums|playlists)|playlists?/(?:lk[.])?[A-Za-z0-9_-]+|users/[A-Za-z0-9_.-]+/playlists/[0-9]+)").matches(route))
        return base + route
    }
    fun close() { dialog?.dismiss() }
    fun handle(data: JSONObject, reply: (JSONObject) -> Unit) {
        val action = data.getString("action")
        if (action == "start") {
            require(dialog == null && WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE))
            val spotify = when(data.getString("source")) {
                "spotify" -> true
                "yandex" -> false
                else -> error("source")
            }
            base = if (spotify) "https://open.spotify.com" else "https://music.yandex.ru"
            target = destination(data.getString("route"))
            id = UUID.randomUUID().toString()
            val profile = "library-$id"
            val web = WebView(host)
            WebViewCompat.setProfile(web, profile)
            web.settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                allowFileAccess = false
                allowContentAccess = false
                mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
                setSupportMultipleWindows(true)
            }
            val label = TextView(host).apply { text = base; setPadding(16,16,4,16) }
            val dlg = Dialog(host,android.R.style.Theme_Material_NoActionBar)
            web.webViewClient = object: WebViewClient() {
                override fun shouldOverrideUrlLoading(v: WebView, r: WebResourceRequest): Boolean {
                    if (!r.isForMainFrame) return false
                    val u = r.url
                    val name = u.host ?: return true
                    val sites = if (spotify) listOf("spotify.com") else listOf("yandex.ru","ya.ru","yandex.com","yandexmusic.ru")
                    return u.scheme != "https" || u.port !in listOf(-1,443) || sites.none { name == it || name.endsWith(".$it") }
                }
                override fun onPageStarted(v: WebView, url: String, icon: android.graphics.Bitmap?) {
                    label.text = Uri.parse(url).host
                }
            }
            web.setDownloadListener { _,_,_,_,_ -> }
            val box = LinearLayout(host).apply { orientation = LinearLayout.VERTICAL }
            val bar = LinearLayout(host)
            bar.addView(label, LinearLayout.LayoutParams(0,-2,1f))
            bar.addView(Button(host).apply { text = "Отмена"; setOnClickListener { dlg.dismiss() } })
            box.addView(bar)
            box.addView(web,LinearLayout.LayoutParams(-1,0,1f))
            dlg.setContentView(box)
            dlg.setOnDismissListener {
                dialog = null; view = null
                web.stopLoading(); box.removeView(web); web.destroy()
                runCatching { ProfileStore.getInstance().deleteProfile(profile) }
            }
            dlg.show()
            dialog = dlg; view = web
            val login = if (spotify) "https://accounts.spotify.com/login?continue="
                else "https://passport.yandex.ru/auth?retpath="
            web.loadUrl(login + Uri.encode(target))
            reply(JSONObject().put("id",id))
            return
        }
        val web = view
        if(web == null || data.optString("id") != id) { reply(JSONObject().put("closed",true)); return }
        when(action) {
            "close" -> close()
            "go" -> { target = destination(data.getString("route")); web.loadUrl(target) }
            "read" -> {
                val u = Uri.parse(web.url.orEmpty())
                val route = u.path.orEmpty().replaceFirst(Regex("^/intl-[a-z-]+/"),"/").trimEnd('/')
                val likesRedirect = base == "https://music.yandex.ru" && Regex("/playlists/lk[.][A-Za-z0-9_-]+").matches(route) &&
                    (target == base + "/collection/tracks" || Regex("/users/[A-Za-z0-9_.-]+/playlists/3").matches(target.removePrefix(base)))
                if ("https://"+u.authority == base && u.scheme == "https" && (likesRedirect || base+route == target || route in listOf("","/home","/collection"))) {
                    web.evaluateJavascript(reader) { value ->
                        val result = JSONObject()
                        if(view === web && value != null && value.length < 1500000)
                            runCatching { result.put("snapshot",JSONObject(value)) }
                        reply(result)
                    }
                    return
                }
            }
            else -> error("action")
        }
        reply(JSONObject())
    }
}
