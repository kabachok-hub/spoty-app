package app.spoty.mobile

import org.junit.Assert.assertEquals
import org.junit.Test

class WebBridgeStartupTest {
    private fun route(probe: () -> Boolean): List<String> {
        val actions = mutableListOf<String>()
        routeWebBridgeStartup(probe, { actions.add("player") }, { actions.add("update") })
        return actions
    }

    @Test fun supportedStartsPlayerOnly() { assertEquals(listOf("player"), route { true }) }
    @Test fun missingFeatureShowsUpdateOnly() { assertEquals(listOf("update"), route { false }) }
    @Test fun unavailableProviderShowsUpdateOnly() {
        assertEquals(listOf("update"), route { throw IllegalStateException("no provider") })
    }
}
