package com.finnvek.gullberrycove

import com.android.billingclient.api.Purchase.PurchaseState
import org.junit.Assert.assertEquals
import org.junit.Test

class ServicesTest {
    @Test fun onlyCompletedValidPurchasesGrantPremiumAndNeedOneAcknowledgement() {
        assertEquals(PremiumState.NEEDS_ACK, premiumState(true, true, PurchaseState.PURCHASED, true, false))
        assertEquals(PremiumState.OWNED, premiumState(true, false, PurchaseState.PURCHASED, true, true))
        assertEquals(PremiumState.UNKNOWN, premiumState(true, true, PurchaseState.PURCHASED, false, false))
        assertEquals(PremiumState.PENDING, premiumState(true, true, PurchaseState.PENDING, true, false))
        assertEquals(PremiumState.UNKNOWN, premiumState(true, true, PurchaseState.UNSPECIFIED_STATE, true, false))
    }

    @Test fun onlyASuccessfulOnlineEmptyQueryCanRevokeCachedPremium() {
        assertEquals(PremiumState.FREE, premiumState(true, true, null, false, false))
        assertEquals(PremiumState.UNKNOWN, premiumState(true, false, null, false, false))
        assertEquals(PremiumState.UNKNOWN, premiumState(false, true, null, false, false))
        assertEquals(PremiumState.UNKNOWN, premiumState(false, true, PurchaseState.PURCHASED, true, false))
    }

    @Test fun breaksRespectBothWinCountAndTimeAcrossSessions() {
        assertEquals(false, breakDue(14, 0, 900_000, 0))
        assertEquals(true, breakDue(15, 10, 900_000, 0))
        assertEquals(false, breakDue(19, 15, 900_000, 100))
        assertEquals(false, breakDue(20, 15, 899_999, 600_000))
        assertEquals(true, breakDue(20, 15, 900_000, 600_000))
        assertEquals(false, breakDue(25, 20, 100_000, 600_000))
    }

    @Test fun onlyAnEarnedAndDismissedRewardPays() {
        val request = Reward(42)
        assertEquals("declined", request.outcome(true))
        request.earned = true
        assertEquals("declined", request.outcome(false))
        assertEquals("granted", request.outcome(true))
    }

    @Test fun unresolvedPlayStateNeverGrantsOrRevokesOwnership() {
        for (state in listOf("checking", "unavailable", "pending", "checkout")) {
            assertEquals(state, ownership(false, state))
            assertEquals("owned", ownership(true, state))
        }
        assertEquals("free", ownership(false, "free"))
    }
}
