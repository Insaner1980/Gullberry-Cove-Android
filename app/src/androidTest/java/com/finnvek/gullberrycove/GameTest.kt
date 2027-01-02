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

    @Test fun pinewoodChartAndReturn() {
        check(BuildConfig.APPLICATION_ID.endsWith(".instrumented"))
        ActivityScenario.launch(MainActivity::class.java).use { game ->
            game.await("!!window.coveBack && !document.querySelector('#loading')")
            val key = "finnvek.gullberryCove.save.v2"
            game.evaluate(
                """localStorage.removeItem('$key.backup')
                    localStorage.setItem('$key', JSON.stringify({version:10, level:103, pinewoodStart:121}))"""
            )
            game.recreate()
            game.await("document.querySelector('#loading button')?.textContent === 'Try again'")
            assertEquals("121", game.evaluate("JSON.parse(localStorage.getItem('$key')).pinewoodStart"))
            game.evaluate(
                """localStorage.setItem('$key', JSON.stringify({
                    version:10, level:137, pinewoodStart:101, place:4, done:[0,1,2,3,5,6],
                    day:'9999-12-31', settings:{tips:false, reduceMotion:'on', muted:true}
                }))"""
            )
            game.evaluate("document.querySelector('#loading button').click()")
            val problems = mutableListOf<String>()
            game.await("document.querySelector('.play')?.textContent.includes('Forest Nursery') && !document.querySelector('#loading')")
            for (orientation in listOf(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT, ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE)) {
                game.onActivity { it.requestedOrientation = orientation }
                val portrait = orientation == ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
                game.await(if (portrait) "innerWidth < innerHeight" else "innerWidth > innerHeight")
                for ((width, zoom) in listOf(-1 to 100, 320 to 100, -1 to 200, 320 to 200)) {
                    game.onActivity { activity ->
                        val web = activity.web
                        web.layoutParams = web.layoutParams.apply {
                            this.width = if (width < 0) width else (width * activity.resources.displayMetrics.density).roundToInt()
                        }
                        web.settings.textZoom = zoom
                    }
                    game.await(if (width > 0) "Math.abs(innerWidth - 320) <= 1" else "innerWidth > 321")
                    game.evaluate("document.documentElement.classList.toggle('large-text', $zoom == 200)")
                    game.await("document.querySelector('.season')?.innerText.includes('Pinewood')")
                    game.evaluate("document.querySelector('.chart-button').click()")
                    game.await("document.querySelectorAll('dialog .destination').length === 2 && !document.querySelector('dialog').getAnimations().length")
                    game.evaluate("requestAnimationFrame(() => requestAnimationFrame(() => window.layoutReady = true))")
                    game.await("window.layoutReady === true")
                    game.evaluate("window.layoutReady = false")
                    val clipped = game.evaluate(
                        """(() => {
                            const items = [...document.querySelectorAll('.season,.play,.chart-button,.chart-tabs button,.destination,.sheet-body > .plain,.marina button')]
                            return items.filter(b => {
                                b.scrollIntoView({block:'center'})
                                const r = b.getBoundingClientRect()
                                return r.left < -1 || r.right > innerWidth + 1 || r.top < -1 || r.bottom > innerHeight + 1 ||
                                    r.height < 44 || b.scrollWidth > b.clientWidth + 2
                            }).map(b => [b.innerText, b.clientWidth, b.scrollWidth, b.offsetHeight])
                        })()"""
                    )
                    if (clipped != "[]") problems.add("portrait=$portrait width=$width zoom=$zoom $clipped")
                    game.evaluate("document.querySelector('.destination').click()")
                    game.await("document.querySelector('.season')?.innerText.includes('Visiting')")
                    assertEquals("true", game.evaluate("window.coveBack()"))
                    game.await("document.querySelector('.season')?.innerText.includes('Pinewood')")
                }
                game.onActivity { it.web.layoutParams = it.web.layoutParams.apply { this.width = -1 } }
            }
            assertEquals(emptyList<String>(), problems)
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
