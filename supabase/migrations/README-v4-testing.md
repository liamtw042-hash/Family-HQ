# Pass 4 — job swaps: test run, in order

Run these top to bottom. You need three accounts: a **parent**, and two kids —
**Jack** and **Mia**.

## 0. Migrate

1. Open the Supabase SQL editor.
2. Paste **all** of `supabase/migrations/2026_v4_swaps.sql` and run it. It's
   additive and re-runnable: existing jobs, logs, coins and privileges are left
   exactly as they are.
3. Stop your dev server, then `npm run build` (or just `npm run dev` again).

## 1. Set the stage

1. As the **parent**, give Jack a job that's due today — "Bins", worth 10 coins.
2. On Coins, adjust **Jack** to **+20 coins** so he has something to offer.

## 2. Making an offer

3. Sign in as **Jack**. Today shows "Bins" with an **Offer to swap** button.
4. Tap it, pick **Mia**, enter **8** coins, offer.
   - Jack's Today now shows "Offered to Mia · 8 coins · waiting" under the job,
     and the job is still his.
5. Try to offer **25** coins: the button is disabled — he only has 20. (The
   database refuses it too, if you get past the button.)

## 3. Accepting

6. Sign in as **Mia**. Today shows: **"Jack will pay you 8 coins to do the
   bins."** Accept.
7. Check straight away, without reloading:
   - **Mia's** Today: "Bins" is now in *her* list, marked "Doing this for Jack ·
     8 coins". Her balance went **up 8**.
   - **Jack's** Today: "Bins" has gone from his list. His balance went **down
     8**. His summary line counts one job fewer.
   - **The parent's** Today: a quiet line under **Swaps today** — "Jack's Bins →
     Mia (8 coins)". Nothing to approve.
8. Coins → history: Jack has "Paid Mia to do Bins −8", Mia has "Doing Bins for
   Jack +8".

## 4. Payday follows the work

9. As **Mia**, tick Bins off.
10. As the **parent**, open **Payday**. The Bins line sits under **Mia**, not
    Jack, marked "swapped from Jack". Pay her. The 10 coins land in Mia's
    balance.

## 5. The rules hold

11. **Can't offer a job you've done.** As Jack (with a second job), tick it off,
    then look for "Offer to swap" — it's gone.
12. **Can't offer a job that's already been swapped.** Once Mia accepted, Jack's
    button is gone for that job.
13. **Declining.** Offer another job to Mia and decline it as her. No coins move;
    the job stays Jack's.
14. **Expiry.** In the SQL editor, back-date an open offer:
    `update job_swaps set due_date = current_date - 1 where status = 'offered';`
    Reload Today — the offer is gone. (`expire_swaps()` runs on load; the row is
    now `expired`.)
15. **Tomorrow, it's Jack's again.** The swap was for one day only — check
    tomorrow (or set the job's due date) and Bins is back on Jack's list.

## 6. The security boundary

16. Signed in as a kid, in the browser console:

    ```js
    // Both must fail. Coins only move through the database functions.
    await supabase.from("coin_ledger").insert({ household_id: "…", member_id: "…", delta: 999 });
    await supabase.from("job_swaps").insert({ /* anything */ });
    ```

    The first is refused by RLS (parents only), the second because `job_swaps`
    has no insert policy and no insert grant at all.

## 7. The cleanup items

17. **"Ticked by" everywhere.** As the parent, tick a kid's job (or have Jack
    tick a job Mia took on): the row shows "Ticked by …" for whoever it wasn't.
    It used to only appear on the parent's own jobs.
18. **The summary can't lie.** Today's "Everything on your list is done" and the
    list underneath are now read off the same array, so the line can't claim
    you're finished while an unticked job is sitting there.
19. **Empty states.** Empty Today, jobs, coins, privileges, Payday and the missed
    list each name the next thing to do and link to it.
