package com.finnvek.gullberrycove

import android.app.Activity
import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.Handler
import android.os.Looper
import android.util.AtomicFile
import androidx.core.content.edit
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import com.android.billingclient.api.AcknowledgePurchaseParams
import com.android.billingclient.api.BillingClient
import com.android.billingclient.api.BillingClient.BillingResponseCode
import com.android.billingclient.api.BillingClient.ProductType
import com.android.billingclient.api.BillingClientStateListener
import com.android.billingclient.api.BillingFlowParams
import com.android.billingclient.api.BillingResult
import com.android.billingclient.api.PendingPurchasesParams
import com.android.billingclient.api.ProductDetails
import com.android.billingclient.api.Purchase
import com.android.billingclient.api.PurchasesUpdatedListener
import com.android.billingclient.api.QueryProductDetailsParams
import com.android.billingclient.api.QueryPurchasesParams
import java.util.concurrent.TimeUnit
import kotlin.coroutines.resume
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withTimeoutOrNull

internal fun ownership(verified: Boolean, state: String) = if (verified) "owned" else state

private const val PRODUCT = "remove_ads"
private const val ACK_JOB = "confirm-premium"
private const val CACHE_WRITE_FAILED = "cache-write-failed"

internal enum class PremiumState { OWNED, NEEDS_ACK, PENDING, FREE, UNKNOWN }

internal fun premiumState(successful: Boolean, online: Boolean, purchaseState: Int?, valid: Boolean, acknowledged: Boolean): PremiumState =
    when {
        !successful -> PremiumState.UNKNOWN

        purchaseState == null -> if (online) PremiumState.FREE else PremiumState.UNKNOWN

        !valid -> PremiumState.UNKNOWN

        purchaseState == Purchase.PurchaseState.PURCHASED ->
            if (acknowledged) PremiumState.OWNED else PremiumState.NEEDS_ACK

        purchaseState == Purchase.PurchaseState.PENDING -> PremiumState.PENDING

        else -> PremiumState.UNKNOWN
    }

private fun List<Purchase>.premium(): Purchase? = filter { it.productsList.any { item -> item.productId == PRODUCT } }
    .maxByOrNull { it.purchaseState == Purchase.PurchaseState.PURCHASED }

private fun Purchase.validFor(packageName: String) = this.packageName == packageName && productsList.singleOrNull()?.productId == PRODUCT &&
    purchaseToken.isNotBlank() && signature.isNotBlank()

private fun playClient(context: Context, listener: PurchasesUpdatedListener) = BillingClient.newBuilder(context)
    .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
    .enableAutoServiceReconnection()
    .setListener(listener).build()

private val purchases = QueryPurchasesParams.newBuilder().setProductType(ProductType.INAPP).build()

private fun BillingClient.confirm(purchase: Purchase, done: (Boolean) -> Unit) {
    val params = AcknowledgePurchaseParams.newBuilder().setPurchaseToken(purchase.purchaseToken).build()
    acknowledgePurchase(params) { done(it.responseCode == BillingResponseCode.OK) }
}

internal class Store(private val activity: Activity, private val changed: () -> Unit) {
    private val cache = AtomicFile(activity.noBackupFilesDir.resolve("purchase"))
    private var verified = runCatching { cache.readFully().isNotEmpty() }.getOrDefault(false)
    private val jobs by lazy { WorkManager.getInstance(activity.applicationContext) }
    private val network = activity.getSystemService(ConnectivityManager::class.java)
    private val online get() = network.getNetworkCapabilities(network.activeNetwork)
        ?.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) == true

    init {
        // Replace the previous token cache with a one-byte ownership flag on upgrade.
        if (verified && cache.baseFile.length() != 1L) remember(true)
        val old = activity.getSharedPreferences("premium", Activity.MODE_PRIVATE)
        if (old.contains("installation")) old.edit { remove("installation") }
    }

    private fun remember(owned: Boolean) {
        verified = owned
        if (!owned) {
            cache.delete()
            return
        }
        val stream = runCatching { cache.startWrite() }.getOrNull() ?: return
        runCatching {
            stream.write(1)
            cache.finishWrite(stream)
        }.onFailure { cache.failWrite(stream) }
    }

    private var details: ProductDetails? = null
    private val offer get() = details?.oneTimePurchaseOfferDetailsList?.firstOrNull {
        it.rentalDetails == null && it.offerId == null
    }
    private val handler = Handler(Looper.getMainLooper())
    private var version = 0
    private var closed = false
    private var connecting = false
    var status = when {
        verified -> "owned"
        BuildConfig.TEST_ADS -> "free"
        else -> "unavailable"
    }
        private set
    val price get() = if (status == "free") offer?.formattedPrice else null
    private val billing = playClient(activity) { result, items ->
        if (!closed && !BuildConfig.TEST_ADS) {
            val purchase = items?.premium()
            if (result.responseCode == BillingResponseCode.OK && purchase != null) {
                reconcile(result, purchase)
            } else {
                refresh()
            }
        }
    }

    private fun update(next: String) {
        status = ownership(verified, next)
        changed()
    }

    private fun begin(): Int {
        val mine = ++version
        details = null
        update("checking")
        handler.postDelayed({
            if (version == mine) {
                version++
                connecting = false
                update("unavailable")
            }
        }, 25_000)
        return mine
    }

    fun refresh() {
        if (closed || connecting || BuildConfig.TEST_ADS) return
        val mine = begin()
        if (billing.connectionState == BillingClient.ConnectionState.CONNECTED) {
            query(mine)
        } else {
            connecting = true
            billing.startConnection(object : BillingClientStateListener {
                override fun onBillingSetupFinished(result: BillingResult) {
                    if (closed || mine != version) return
                    connecting = false
                    if (result.responseCode == BillingResponseCode.OK) {
                        query(mine)
                    } else {
                        update("unavailable")
                    }
                }
                override fun onBillingServiceDisconnected() {
                    if (closed || status == "checkout") return
                    connecting = false
                    version++
                    update("unavailable")
                }
            })
        }
    }

    private fun query(mine: Int) {
        billing.queryPurchasesAsync(purchases) { result, items ->
            if (version == mine) reconcile(result, items.premium())
        }
    }

    private var acknowledging: String? = null

    private fun reconcile(result: BillingResult, purchase: Purchase?) {
        connecting = false
        version++
        val state = premiumState(
            result.responseCode == BillingResponseCode.OK,
            online,
            purchase?.purchaseState,
            purchase?.validFor(activity.packageName) == true,
            purchase?.isAcknowledged == true
        )
        when (state) {
            PremiumState.UNKNOWN -> update("unavailable")

            PremiumState.PENDING -> update("pending")

            PremiumState.FREE -> {
                if (verified) {
                    remember(false)
                    jobs.cancelUniqueWork(ACK_JOB)
                    acknowledging = null
                }
                unowned(begin())
            }

            PremiumState.OWNED, PremiumState.NEEDS_ACK -> {
                if (!verified || cache.baseFile.length() != 1L) remember(true)
                update("owned")
                if (state == PremiumState.NEEDS_ACK && purchase != null && acknowledging != purchase.purchaseToken) {
                    val token = purchase.purchaseToken
                    acknowledging = token
                    // The fallback has no purchase data. It re-queries Play if this process exits.
                    val job = OneTimeWorkRequestBuilder<PurchaseRetry>()
                        .setInputData(workDataOf(CACHE_WRITE_FAILED to (cache.baseFile.length() == 0L)))
                        .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                        .setInitialDelay(1, TimeUnit.MINUTES).build()
                    jobs.enqueueUniqueWork(ACK_JOB, ExistingWorkPolicy.KEEP, job)
                    billing.confirm(purchase) { success ->
                        if (!closed && acknowledging == token) {
                            acknowledging = null
                            if (success) jobs.cancelUniqueWork(ACK_JOB)
                        }
                    }
                }
            }
        }
    }

    private fun unowned(mine: Int) {
        val product = QueryProductDetailsParams.Product.newBuilder().setProductType(ProductType.INAPP)
            .setProductId(PRODUCT).build()
        val params = QueryProductDetailsParams.newBuilder().setProductList(listOf(product)).build()
        billing.queryProductDetailsAsync(params) { result, products ->
            if (version != mine) return@queryProductDetailsAsync
            version++
            if (result.responseCode == BillingResponseCode.OK) {
                details = products.productDetailsList.find { it.productId == PRODUCT }
                update("free")
            } else {
                update("unavailable")
            }
        }
    }

    fun buy() {
        if (price == null || !billing.isReady) return refresh()
        val item = BillingFlowParams.ProductDetailsParams.newBuilder()
            .setProductDetails(details ?: return).setOfferToken(offer?.offerToken ?: return).build()
        val params = BillingFlowParams.newBuilder().setProductDetailsParamsList(listOf(item)).build()
        update("checkout")
        if (billing.launchBillingFlow(activity, params).responseCode != BillingResponseCode.OK) refresh()
    }

    fun close() {
        closed = true
        version++
        handler.removeCallbacksAndMessages(null)
        billing.endConnection()
    }
}

/** Recheck a delivered purchase if the immediate acknowledgement was interrupted. */
class PurchaseRetry(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        if (BuildConfig.TEST_ADS || (
                !inputData.getBoolean(CACHE_WRITE_FAILED, false) &&
                    !applicationContext.noBackupFilesDir.resolve("purchase").exists()
                )
        ) {
            return Result.success()
        }
        val client = playClient(applicationContext) { _, _ -> }
        try {
            return withTimeoutOrNull(30_000) {
                suspendCancellableCoroutine<Result> { task ->
                    fun finish(result: Result) {
                        if (task.isActive) task.resume(result)
                    }
                    client.startConnection(object : BillingClientStateListener {
                        override fun onBillingServiceDisconnected() = finish(Result.retry())
                        override fun onBillingSetupFinished(result: BillingResult) {
                            if (!task.isActive) return
                            if (result.responseCode != BillingResponseCode.OK) return finish(Result.retry())
                            client.queryPurchasesAsync(purchases) { response, items ->
                                if (!task.isActive) return@queryPurchasesAsync
                                val item = items.premium()
                                when {
                                    response.responseCode != BillingResponseCode.OK -> finish(Result.retry())

                                    item == null || item.isAcknowledged ||
                                        item.purchaseState != Purchase.PurchaseState.PURCHASED ||
                                        !item.validFor(applicationContext.packageName) -> finish(Result.success())

                                    else -> client.confirm(item) { finish(if (it) Result.success() else Result.retry()) }
                                }
                            }
                        }
                    })
                }
            } ?: Result.retry()
        } finally {
            client.endConnection()
        }
    }
}
