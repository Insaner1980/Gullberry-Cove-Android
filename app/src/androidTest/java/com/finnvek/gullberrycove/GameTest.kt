package com.finnvek.gullberrycove

import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ActivityInfo
import android.os.SystemClock
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit
import kotlin.math.roundToInt
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class GameTest {
    private fun ActivityScenario<MainActivity>.evaluate(script: String): String {
        val answer = LinkedBlockingQueue<String>()
        onActivity { it.web.evaluateJavascript(script) { result -> answer.offer(result) } }
        return checkNotNull(answer.poll(10, TimeUnit.SECONDS))
    }

    private fun ActivityScenario<MainActivity>.await(script: String) {
        val limit = SystemClock.elapsedRealtime() + 30_000
        while (evaluate(script) != "true") {
            check(SystemClock.elapsedRealtime() < limit) { script }
            SystemClock.sleep(150)
        }
    }

    @Test fun localGameRotationAndTextZoom() {
        ActivityScenario.launch(MainActivity::class.java).use { game ->
            game.await("!!window.coveBack && !document.querySelector('#loading') && !!window.Cove")
            assertEquals("\"$GAME\"", game.evaluate("location.href"))
            game.evaluate("if (!document.querySelector('.home')) window.coveBack()")
            game.await("!!document.querySelector('.home .to-settings')")
            game.evaluate("document.querySelector('.home .to-settings').click()")
            game.await("!!document.querySelector('dialog .settings')")
            for (orientation in listOf(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT, ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE)) {
                game.onActivity { it.requestedOrientation = orientation }
                val portrait = orientation == ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
                game.await(if (portrait) "innerWidth < innerHeight" else "innerWidth > innerHeight")
                for ((width, zoom) in listOf(320 to 100, -1 to 200, 320 to 200)) {
                    game.onActivity { activity ->
                        val web = activity.web
                        web.layoutParams = web.layoutParams.apply {
                            this.width = if (width < 0) width else (width * activity.resources.displayMetrics.density).roundToInt()
                        }
                        web.settings.textZoom = zoom
                    }
                    if (width > 0) game.await("Math.abs(innerWidth - 320) <= 1")
                    game.evaluate("document.documentElement.classList.toggle('large-text', $zoom == 200)")
                    game.await(
                        """(() => {
                        const buttons = [...document.querySelectorAll('dialog button')]
                        const guide = buttons.find(b => b.innerText === 'Island Guide')
                        const restore = buttons.find(b => b.textContent === 'Restore purchase')
                        const policy = document.querySelector('dialog a.guide-link')
                        if (!policy || policy.href !== 'https://finnvek.com/privacy/gullberry-cove/') return false
                        policy.scrollIntoView({block:'center'})
                        const link = policy.getBoundingClientRect()
                        if (link.top < 0 || link.bottom > innerHeight || link.left < 0 || link.right > innerWidth ||
                            link.height < 48 || policy.scrollWidth > policy.clientWidth + 1) return false
                        if (!guide || !restore) return false
                        const offer = document.querySelector('.premium')
                        if (!offer || !offer.textContent.includes('Premium') || offer.scrollWidth > offer.clientWidth + 1) return false
                        if (restore.hidden !== (${BuildConfig.TEST_ADS} || offer.textContent.includes('Premium active'))) return false
                        if (!restore.hidden) {
                            restore.scrollIntoView({block:'center'})
                            const rect = restore.getBoundingClientRect()
                            if (rect.top < 0 || rect.bottom > innerHeight || restore.scrollWidth > restore.clientWidth + 1) return false
                        }
                        guide.scrollIntoView({block:'center'})
                        const box = guide.getBoundingClientRect()
                        return box.top >= 0 && box.bottom <= innerHeight && box.left >= 0 &&
                            box.right <= innerWidth && box.height >= 48 && guide.scrollWidth <= guide.clientWidth + 1
                    })()"""
                    )
                    game.onActivity { it.web.layoutParams = it.web.layoutParams.apply { this.width = -1 } }
                }
            }
            val instrumentation = InstrumentationRegistry.getInstrumentation()
            val filter = IntentFilter(Intent.ACTION_VIEW).apply {
                addCategory(Intent.CATEGORY_BROWSABLE)
                addDataScheme("https")
                addDataAuthority("finnvek.com", null)
                addDataPath("/privacy/gullberry-cove/", android.os.PatternMatcher.PATTERN_LITERAL)
            }
            val monitor = instrumentation.addMonitor(filter, null, true)
            try {
                game.evaluate("document.querySelector('dialog a.guide-link').click()")
                val deadline = SystemClock.elapsedRealtime() + 5_000
                while (monitor.hits == 0 && SystemClock.elapsedRealtime() < deadline) SystemClock.sleep(100)
                assertEquals(1, monitor.hits)
                game.await("location.href === '$GAME' && !!document.querySelector('dialog .settings')")
            } finally {
                instrumentation.removeMonitor(monitor)
            }
            assertEquals("true", game.evaluate("window.coveBack()"))
            game.await("!document.querySelector('dialog')")
            assertEquals("false", game.evaluate("window.coveBack()"))
        }
    }
}
