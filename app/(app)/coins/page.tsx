"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { useHousehold } from "@/components/household-context";
import { Avatar } from "@/components/Avatar";
import { PageHeader, SectionLabel, Card, EmptyState } from "@/components/ui";
import { inputClass, labelClass } from "@/components/AuthShell";
import { formatStamp } from "@/lib/dates";
import { useCoins, usePrivileges } from "@/lib/hooks";
import type { Privilege } from "@/lib/types";

export default function CoinsPage() {
  const { profile, household, members, isParent } = useHousehold();
  const { ledger, balances, balance, pendingCoins, loaded, adjust } = useCoins(
    household.id,
    profile.id,
  );
  const {
    privileges,
    requests,
    loaded: privLoaded,
    request,
    addPrivilege,
    togglePrivilege,
    removePrivilege,
  } = usePrivileges(household.id, profile.id);

  const memberName = useCallback(
    (id: string) => members.find((m) => m.id === id)?.name ?? "Someone",
    [members],
  );

  const activePrivileges = privileges.filter((p) => p.active);
  const myLedger = isParent ? ledger : ledger.filter((e) => e.member_id === profile.id);

  return (
    <div>
      <PageHeader
        title="Coins"
        action={
          isParent ? (
            <Link
              href="/payday"
              className="mt-1 shrink-0 rounded-full bg-accent px-4 py-2 text-sm font-semibold text-white"
            >
              Payday
            </Link>
          ) : undefined
        }
      />

      {/* Balance ------------------------------------------------------------ */}
      {isParent ? (
        <>
          <SectionLabel>Balances</SectionLabel>
          <Card className="mx-5 divide-y divide-line">
            {members.map((m) => (
              <BalanceRow
                key={m.id}
                name={m.name}
                color={m.color}
                balance={balances.get(m.id) ?? 0}
                onAdjust={(delta, reason) => adjust(m.id, delta, reason, profile.id)}
              />
            ))}
          </Card>
        </>
      ) : (
        <div className="px-5 pt-3">
          <Card className="px-5 py-5">
            <div className="flex items-baseline justify-between">
              <span className="font-medium text-ink-soft">Your balance</span>
              <span className="text-3xl font-semibold tabular-nums">
                {balance}
                <span className="ml-1.5 text-lg font-normal text-ink-soft">coins</span>
              </span>
            </div>
            {pendingCoins > 0 && (
              <p className="mt-1.5 text-sm text-ink-soft">
                {pendingCoins} coins pending — a parent pays these on payday
              </p>
            )}
          </Card>
        </div>
      )}

      {/* Privileges --------------------------------------------------------- */}
      {isParent ? (
        <ParentPrivileges
          privileges={privileges}
          loaded={privLoaded}
          onAdd={addPrivilege}
          onToggle={togglePrivilege}
          onRemove={removePrivilege}
        />
      ) : (
        <>
          <SectionLabel>What you can get</SectionLabel>
          {privLoaded && activePrivileges.length === 0 && (
            <Card className="mx-5 px-5 py-6 text-center text-ink-soft">
              Nothing to spend coins on yet — ask a parent to add something.
            </Card>
          )}
          <ul className="space-y-2.5 px-5">
            {activePrivileges.map((priv) => {
              const pendingMine = requests.some(
                (r) =>
                  r.privilege_id === priv.id &&
                  r.member_id === profile.id &&
                  r.status === "pending",
              );
              const shortfall = priv.cost - balance;
              const affordable = shortfall <= 0;
              return (
                <li key={priv.id}>
                  <Card className="flex items-center justify-between gap-3 p-4">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{priv.title}</p>
                      <p className="text-sm text-ink-soft">{priv.cost} coins</p>
                    </div>
                    {pendingMine ? (
                      <span className="shrink-0 rounded-xl bg-canvas px-4 py-2 text-sm font-medium text-ink-soft">
                        Requested
                      </span>
                    ) : affordable ? (
                      <button
                        onClick={() => request(priv.id)}
                        className="shrink-0 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-white"
                      >
                        Request
                      </button>
                    ) : (
                      <span className="shrink-0 rounded-xl px-4 py-2 text-sm font-medium text-ink-faint">
                        {shortfall} coins short
                      </span>
                    )}
                  </Card>
                </li>
              );
            })}
          </ul>
        </>
      )}

      {/* Ledger ------------------------------------------------------------- */}
      <SectionLabel>{isParent ? "All coin history" : "Your coins"}</SectionLabel>
      {loaded && myLedger.length === 0 ? (
        <EmptyState
          title="No coins yet"
          body={
            isParent
              ? "Nothing has been paid out. Run Payday to award the first coins."
              : "Nothing yet. Tick your jobs off — a parent pays them out on payday."
          }
          action={
            isParent
              ? { href: "/payday", label: "Go to Payday" }
              : { href: "/", label: "See your jobs" }
          }
        />
      ) : (
        <ul className="mb-4 space-y-2 px-5">
          {myLedger.map((entry) => (
            <li key={entry.id}>
              <Card className="flex items-center justify-between gap-3 p-4">
                <div className="min-w-0">
                  <p className="truncate font-medium">{entry.reason || "Adjustment"}</p>
                  <p className="text-xs text-ink-faint">
                    {isParent ? `${memberName(entry.member_id)} · ` : ""}
                    {formatStamp(entry.created_at)}
                  </p>
                </div>
                <span
                  className={`shrink-0 tabular-nums ${
                    entry.delta >= 0 ? "font-semibold text-ink" : "text-ink-soft"
                  }`}
                >
                  {entry.delta >= 0 ? `+${entry.delta}` : `−${Math.abs(entry.delta)}`}
                </span>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

function BalanceRow({
  name,
  color,
  balance,
  onAdjust,
}: {
  name: string;
  color: string;
  balance: number;
  onAdjust: (delta: number, reason: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [sign, setSign] = useState<1 | -1>(1);

  function submit() {
    const n = Math.floor(Number(amount));
    if (!n || n <= 0) return;
    onAdjust(sign * n, reason.trim());
    setAmount("");
    setReason("");
    setSign(1);
    setOpen(false);
  }

  return (
    <div className="px-4 py-3">
      <div className="flex items-center gap-3">
        <Avatar name={name} color={color} size="sm" />
        <span className="flex-1 font-medium">{name}</span>
        <span className="tabular-nums text-ink-soft">{balance} coins</span>
        <button
          onClick={() => setOpen((o) => !o)}
          className="rounded-lg border border-line px-3 py-1.5 text-sm font-medium text-ink-soft"
        >
          {open ? "Close" : "Adjust"}
        </button>
      </div>
      {open && (
        <div className="mt-3 space-y-2.5">
          <div className="flex gap-2">
            <button
              onClick={() => setSign(1)}
              className={`flex-1 rounded-xl border py-2 text-sm font-semibold ${
                sign === 1
                  ? "border-accent bg-accent-soft text-accent-ink"
                  : "border-line text-ink-soft"
              }`}
            >
              Add
            </button>
            <button
              onClick={() => setSign(-1)}
              className={`flex-1 rounded-xl border py-2 text-sm font-semibold ${
                sign === -1
                  ? "border-accent bg-accent-soft text-accent-ink"
                  : "border-line text-ink-soft"
              }`}
            >
              Remove
            </button>
          </div>
          <input
            type="number"
            inputMode="numeric"
            min={1}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className={inputClass}
            placeholder="How many"
            aria-label="Amount"
          />
          <input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className={inputClass}
            placeholder="Reason (helped with the garage)"
            aria-label="Reason"
          />
          <button
            onClick={submit}
            disabled={!amount}
            className="w-full rounded-xl bg-accent py-2.5 font-semibold text-white disabled:opacity-50"
          >
            {sign === 1 ? "Add coins" : "Remove coins"}
          </button>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

function ParentPrivileges({
  privileges,
  loaded,
  onAdd,
  onToggle,
  onRemove,
}: {
  privileges: Privilege[];
  loaded: boolean;
  onAdd: (title: string, cost: number) => Promise<void>;
  onToggle: (priv: Privilege) => Promise<void>;
  onRemove: (priv: Privilege) => Promise<void>;
}) {
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [cost, setCost] = useState("");

  async function add() {
    const c = Math.max(0, Math.floor(Number(cost) || 0));
    if (!title.trim()) return;
    await onAdd(title.trim(), c);
    setTitle("");
    setCost("");
    setAdding(false);
  }

  return (
    <>
      <div className="flex items-center justify-between px-5 pb-2 pt-5">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-faint">
          Privileges
        </h2>
        {!adding && (
          <button
            onClick={() => setAdding(true)}
            className="text-sm font-semibold text-accent"
          >
            + Add
          </button>
        )}
      </div>

      {adding && (
        <div className="mx-5 mb-3 space-y-2.5 rounded-2xl border border-line bg-white p-4 shadow-card">
          <div>
            <label className={labelClass} htmlFor="privTitle">
              What coins buy
            </label>
            <input
              id="privTitle"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className={inputClass}
              placeholder="Extra screen time"
              autoFocus
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="privCost">
              Cost in coins
            </label>
            <input
              id="privCost"
              type="number"
              inputMode="numeric"
              min={0}
              value={cost}
              onChange={(e) => setCost(e.target.value)}
              className={inputClass}
              placeholder="20"
            />
          </div>
          <div className="flex gap-3 pt-1">
            <button
              onClick={() => setAdding(false)}
              className="flex-1 rounded-xl border border-line py-2.5 font-medium text-ink-soft"
            >
              Cancel
            </button>
            <button
              onClick={add}
              disabled={!title.trim()}
              className="flex-1 rounded-xl bg-accent py-2.5 font-semibold text-white disabled:opacity-50"
            >
              Add
            </button>
          </div>
        </div>
      )}

      {loaded && privileges.length === 0 && !adding && (
        <EmptyState
          title="No privileges yet"
          body="Name the first thing coins can buy — screen time, a late night, who picks the takeaway."
          action={{ label: "Add a privilege", onClick: () => setAdding(true) }}
        />
      )}

      {privileges.length > 0 && (
        <ul className="space-y-2.5 px-5">
          {privileges.map((priv) => (
            <li key={priv.id}>
              <Card className="flex items-center justify-between gap-3 p-4">
                <div className="min-w-0">
                  <p
                    className={`truncate font-medium ${priv.active ? "" : "text-ink-faint"}`}
                  >
                    {priv.title}
                  </p>
                  <p className="text-sm text-ink-soft">
                    {priv.cost} coins{priv.active ? "" : " · hidden"}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    onClick={() => onToggle(priv)}
                    className="rounded-lg border border-line px-3 py-1.5 text-sm font-medium text-ink-soft"
                  >
                    {priv.active ? "Hide" : "Show"}
                  </button>
                  <button
                    onClick={() => onRemove(priv)}
                    aria-label={`Delete ${priv.title}`}
                    className="rounded-lg p-2 text-ink-faint hover:text-red-600"
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <path
                        d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2m2 0v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V7"
                        stroke="currentColor"
                        strokeWidth="1.7"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </button>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
