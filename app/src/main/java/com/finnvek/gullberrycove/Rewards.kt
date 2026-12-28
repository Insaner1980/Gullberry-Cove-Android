package com.finnvek.gullberrycove

import android.app.Activity
import android.os.Handler
import android.os.Looper
import androidx.core.content.edit
import com.google.android.libraries.ads.mobile.sdk.MobileAds
import com.google.android.libraries.ads.mobile.sdk.common.AdLoadCallback
import com.google.android.libraries.ads.mobile.sdk.common.AdRequest
import com.google.android.libraries.ads.mobile.sdk.common.FullScreenContentError
import com.google.android.libraries.ads.mobile.sdk.common.LoadAdError
import com.google.android.libraries.ads.mobile.sdk.initialization.InitializationConfig
import com.google.android.libraries.ads.mobile.sdk.interstitial.InterstitialAd
import com.google.android.libraries.ads.mobile.sdk.interstitial.InterstitialAdEventCallback
import com.google.android.libraries.ads.mobile.sdk.rewarded.RewardedAd
import com.google.android.libraries.ads.mobile.sdk.rewarded.RewardedAdEventCallback
import com.google.android.ump.ConsentInformation
import com.google.android.ump.ConsentRequestParameters
import com.google.android.ump.UserMessagingPlatform
import kotlin.concurrent.thread

internal fun breakDue(level: Int, lastLevel: Int, now: Long, lastAd: Long): Boolean =
    level >= 15 && level - lastLevel >= 5 && now - lastAd >= 300_000L

internal class Rewards(
    private val activity: Activity,
    private val free: () -> Boolean,
    private val changed: () -> Unit,
    private val result: (Int, String) -> Unit
) {
    private val handler = Handler(Looper.getMainLooper())
    private val configured = BuildConfig.TEST_ADS || (
        BuildConfig.ADULT_AUDIENCE && BuildConfig.AD_APP.isNotBlank() &&
            BuildConfig.AD_UNIT.isNotBlank()
        )
    private val consent by lazy { UserMessagingPlatform.getConsentInformation(activity) }
    private var refreshed = false
    private var needsForm = false
    private var island = false
    private var pastIntro = false
    private var requestedConsent = false
    private var retryConsentAt = 0L
    private var foreground = false
    private var wanted = false
    private val history = activity.getSharedPreferences(if (BuildConfig.TEST_ADS) "demo-breaks" else "ad-breaks", Activity.MODE_PRIVATE)
    private var completed = 0
    private var interstitial: InterstitialAd? = null
    private var loadedAt = 0L
    private val fresh get() = android.os.SystemClock.elapsedRealtime() - loadedAt < AD_LIFETIME
    private val expire = Runnable {
        discard()
        changed()
    }
    private val due get() = completed >= 15 && !island && BuildConfig.INTERSTITIAL_UNIT.isNotBlank() &&
        breakDue(completed, history.getInt("level", 10), System.currentTimeMillis(), history.getLong("time", 0))
    val breakReady get() = allowed && foreground && !overlay && due && interstitial != null && fresh
    private var generation = 0
    private var loading = false
    private var loaded: RewardedAd? = null
    private var showing: Reward? = null
    private var form = false
    private var closed = false
    private val allowed get() = configured && !closed && free() && refreshed && !form &&
        !needsForm && consent.canRequestAds()
    val privacy get() = island && configured && consent.privacyOptionsRequirementStatus ==
        ConsentInformation.PrivacyOptionsRequirementStatus.REQUIRED
    val ready get() = allowed && loaded != null && fresh && wanted && foreground && showing == null
    val overlay get() = form || showing != null

    private fun start() {
        requestedConsent = true
        val params = ConsentRequestParameters.Builder().build()
        consent.requestConsentInfoUpdate(activity, params, {
            if (!closed) {
                refreshed = true
                needsForm = consent.consentStatus == ConsentInformation.ConsentStatus.REQUIRED
                update()
            }
        }, { if (!closed) consentFailed() })
    }

    private fun consentFailed() {
        refreshed = false
        requestedConsent = false
        retryConsentAt = android.os.SystemClock.elapsedRealtime() + 60_000
        changed()
    }

    fun resume(active: Boolean) {
        foreground = active
        update()
    }

    fun screen(home: Boolean, level: Int = 0) {
        island = home
        pastIntro = level > 10
        completed = 0
        discard()
        prepare(false)
    }

    fun won(level: Int) {
        if (island || overlay) return
        discard()
        completed = level
        prepare(false)
    }

    fun prepare(value: Boolean) {
        wanted = value
        update()
    }

    fun privacyOptions() {
        if (!privacy || !foreground || overlay) return
        displayForm(true)
    }

    private fun displayForm(options: Boolean) {
        form = true
        discard()
        changed()
        val done = com.google.android.ump.ConsentForm.OnConsentFormDismissedListener { error ->
            if (!closed) {
                form = false
                needsForm = false
                if (error != null) {
                    consentFailed()
                } else {
                    refreshed = true
                    update()
                }
            }
        }
        if (options) {
            UserMessagingPlatform.showPrivacyOptionsForm(activity, done)
        } else {
            UserMessagingPlatform.loadAndShowConsentFormIfRequired(activity, done)
        }
    }

    fun update() {
        if (closed) return
        val consentScreen = configured && island && pastIntro && foreground
        if (consentScreen && free() && !overlay) {
            if (!requestedConsent && android.os.SystemClock.elapsedRealtime() >= retryConsentAt) start()
            if (needsForm) return displayForm(false)
        }
        updateAds()
        changed()
    }

    private fun updateAds() {
        if (!allowed || (!wanted && !due)) {
            discard()
        } else if (foreground && !overlay && !loading) {
            if (!fresh) discard()
            if (wanted && loaded == null) {
                load(false)
            } else if (!wanted && due && interstitial == null) {
                load(true)
            }
        }
    }

    private fun discard() {
        handler.removeCallbacks(expire)
        generation++
        interstitial = null
        loaded = null
    }

    private fun load(between: Boolean) {
        val mine = generation
        loading = true
        thread {
            val initialized = runCatching {
                synchronized(MobileAds::class.java) {
                    if (!started) {
                        MobileAds.initialize(activity.applicationContext, InitializationConfig.Builder(BuildConfig.AD_APP).build())
                        started = true
                    }
                }
            }.isSuccess
            activity.runOnUiThread {
                if (closed) return@runOnUiThread
                val current = initialized && mine == generation
                if (!current || !allowed || !foreground) {
                    loading = false
                    if (initialized) update()
                    return@runOnUiThread
                }
                fun complete(reward: RewardedAd? = null, ad: InterstitialAd? = null) {
                    activity.runOnUiThread { onLoadComplete(mine, reward, ad) }
                }
                runCatching {
                    if (between) {
                        InterstitialAd.load(
                            AdRequest.Builder(BuildConfig.INTERSTITIAL_UNIT).build(),
                            object : AdLoadCallback<InterstitialAd> {
                                override fun onAdLoaded(ad: InterstitialAd) = complete(ad = ad)
                                override fun onAdFailedToLoad(adError: LoadAdError) = complete()
                            }
                        )
                    } else {
                        RewardedAd.load(
                            AdRequest.Builder(BuildConfig.AD_UNIT).build(),
                            object : AdLoadCallback<RewardedAd> {
                                override fun onAdLoaded(ad: RewardedAd) = complete(reward = ad)
                                override fun onAdFailedToLoad(adError: LoadAdError) = complete()
                            }
                        )
                    }
                }.onFailure { complete() }
            }
        }
    }

    private fun onLoadComplete(mine: Int, reward: RewardedAd?, ad: InterstitialAd?) {
        if (closed) return
        loading = false
        if (generation != mine) return update()
        loadedAt = android.os.SystemClock.elapsedRealtime()
        if (allowed && wanted) loaded = reward
        if (allowed && due) interstitial = ad
        if (loaded != null || interstitial != null) handler.postDelayed(expire, AD_LIFETIME)
        changed()
    }

    fun showBreak(id: Int) {
        val ad = interstitial
        if (!breakReady || ad == null) return result(id, "declined")
        val level = completed
        completed = 0
        discard()
        val request = Reward(id)
        showing = request
        changed()
        fun finish() {
            if (showing !== request || closed) return
            showing = null
            changed()
            result(id, "dismissed")
        }
        ad.adEventCallback = object : InterstitialAdEventCallback {
            override fun onAdShowedFullScreenContent() {
                activity.runOnUiThread {
                    if (showing === request) {
                        request.started = true
                        history.edit {
                            putInt("level", level)
                            putLong("time", System.currentTimeMillis())
                        }
                        result(id, "started")
                        handler.postDelayed({ finish() }, 120_000)
                    }
                }
            }
            override fun onAdDismissedFullScreenContent() = activity.runOnUiThread { finish() }
            override fun onAdFailedToShowFullScreenContent(fullScreenContentError: FullScreenContentError) =
                activity.runOnUiThread { finish() }
        }
        handler.postDelayed({ if (!request.started) finish() }, 10_000)
        runCatching { ad.show(activity) }.onFailure { finish() }
    }

    fun show(id: Int) {
        val ad = loaded
        if (!ready || ad == null) return result(id, "declined")
        discard()
        wanted = false
        val request = Reward(id)
        showing = request
        changed()
        fun finish(success: Boolean) {
            if (showing !== request || closed) return
            showing = null
            changed()
            result(request.id, request.outcome(success))
        }
        ad.adEventCallback = object : RewardedAdEventCallback {
            override fun onAdShowedFullScreenContent() {
                activity.runOnUiThread {
                    if (showing === request) {
                        request.started = true
                        history.edit { putLong("time", System.currentTimeMillis()) }
                        result(id, "started")
                        handler.postDelayed({ finish(false) }, 120_000)
                    }
                }
            }
            override fun onAdDismissedFullScreenContent() {
                activity.runOnUiThread { finish(true) }
            }
            override fun onAdFailedToShowFullScreenContent(fullScreenContentError: FullScreenContentError) {
                activity.runOnUiThread { finish(false) }
            }
        }
        handler.postDelayed({ if (!request.started) finish(false) }, 10_000)
        runCatching { ad.show(activity) { activity.runOnUiThread { request.earned = true } } }
            .onFailure { finish(false) }
    }

    fun close() {
        closed = true
        showing = null
        discard()
        handler.removeCallbacksAndMessages(null)
    }

    companion object {
        private const val AD_LIFETIME = 55 * 60_000L
        private var started = false
    }
}

internal class Reward(val id: Int) {
    var started = false
    var earned = false
    fun outcome(dismissed: Boolean) = if (dismissed && earned) "granted" else "declined"
}
