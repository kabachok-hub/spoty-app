package app.spoty.mobile

/** Keep an unsupported or missing Android WebView out of the player and native bridge. */
internal fun routeWebBridgeStartup(hasBridge: () -> Boolean, openPlayer: () -> Unit, showUpdate: () -> Unit) {
    val supported = try { hasBridge() } catch (_: RuntimeException) { false }
    if (supported) openPlayer() else showUpdate()
}
