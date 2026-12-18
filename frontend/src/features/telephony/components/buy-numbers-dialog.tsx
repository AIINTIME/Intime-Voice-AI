"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Globe, Loader2, PhoneCall, Plus, Search, ShieldAlert } from "lucide-react";
import {
  listAvailableCountries,
  listNumberProviders,
  purchasePhoneNumber,
  searchAvailableNumbers,
  type AvailableNumber,
  type CountryOption,
  type NumberProviderInfo,
  type ProviderError,
  type PurchaseResult,
} from "@/features/telephony/api/phone-numbers";
import {
  FlagTile,
  GlassDialog,
  IconField,
  SelectField,
  extractErrorDetail,
  fieldBase,
  glassButtonCls,
  primaryButtonCls,
} from "@/features/telephony/components/telephony-ui";
import { useT } from "@/lib/i18n/language-provider";
import { cn } from "@/lib/utils";

const SEARCH_DEBOUNCE_MS = 350;

function formatFee(amount: number | null, currency: string | null, perMonth: string, onPurchase: string): string {
  if (amount === null) return onPurchase;
  try {
    return `${new Intl.NumberFormat(undefined, { style: "currency", currency: currency ?? "USD" }).format(amount)}${perMonth}`;
  } catch {
    return `${amount}${currency ? ` ${currency}` : ""}${perMonth}`;
  }
}

export function BuyNumbersDialog(props: { open: boolean; onClose: () => void; onPurchased: (result: PurchaseResult) => void }) {
  if (!props.open) return null;
  return <BuyNumbersForm {...props} />;
}

function BuyNumbersForm({ onClose, onPurchased }: { open: boolean; onClose: () => void; onPurchased: (result: PurchaseResult) => void }) {
  const t = useT();
  const [providers, setProviders] = useState<NumberProviderInfo[] | null>(null);
  const [filter, setFilter] = useState<string>("all");
  const [providerErrors, setProviderErrors] = useState<ProviderError[]>([]);
  const [countries, setCountries] = useState<CountryOption[]>([]);
  const [country, setCountry] = useState("");
  const [query, setQuery] = useState("");
  const [numbers, setNumbers] = useState<AvailableNumber[] | null>(null);
  const [setupError, setSetupError] = useState<string | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [buying, setBuying] = useState<string | null>(null);
  const [buyError, setBuyError] = useState<string | null>(null);
  const searchSeq = useRef(0);
  const anyConfigured = !!providers?.some((p) => p.configured);

  // Which carrier is behind this pop-up, and (if it's usable) the countries it sells numbers in.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const info = await listNumberProviders();
        if (cancelled) return;
        setProviders(info);
        if (!info.some((p) => p.configured)) return;
        const list = await listAvailableCountries();
        if (cancelled) return;
        setCountries(list);
        setCountry((list.find((c) => c.code === "IN") ?? list.find((c) => c.code === "US") ?? list[0])?.code ?? "");
      } catch (e) {
        if (!cancelled) setSetupError(extractErrorDetail(e) ?? t("telephony.buy.loadError", "Couldn't load available numbers."));
      }
    })();
    return () => {
      cancelled = true;
    };
    // `t` is deliberately omitted: its identity changes when a locale finishes loading, which
    // would refetch and reset the chosen country mid-use. Only the error fallbacks read it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Changing the carrier tab can remove the chosen country from the list: move to India, else the first one left.
  function selectCarrier(key: string) {
    setFilter(key);
    const allowed = countries.filter((c) => key === "all" || !c.providers || c.providers.includes(key));
    if (allowed.length && !allowed.some((c) => c.code === country)) {
      setCountry((allowed.find((c) => c.code === "IN") ?? allowed[0]).code);
    }
  }

  // Re-search whenever the country or the typed digits change (debounced while typing).
  useEffect(() => {
    if (!country || !anyConfigured) return undefined;
    const seq = ++searchSeq.current;
    const timer = setTimeout(() => {
      setNumbers(null);
      setSearchError(null);
      setProviderErrors([]);
      searchAvailableNumbers(country, query)
        .then((res) => {
          if (seq !== searchSeq.current) return;
          setNumbers(res.numbers);
          setProviderErrors(res.errors);
        })
        .catch((e) => {
          if (seq !== searchSeq.current) return;
          setNumbers([]);
          setSearchError(extractErrorDetail(e) ?? t("telephony.buy.searchError", "Couldn't search for numbers."));
        });
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `t` omitted for the same reason as above
  }, [country, query, anyConfigured]);

  async function handleBuy(number: string, provider: string, monthlyFee?: number | null, currency?: string | null) {
    setBuying(number);
    setBuyError(null);
    try {
      const result = await purchasePhoneNumber(number, provider, monthlyFee, currency);
      onPurchased(result);
      onClose();
    } catch (e) {
      setBuyError(extractErrorDetail(e) ?? t("telephony.buy.buyError", "Couldn't buy this number."));
      setConfirming(null);
    } finally {
      setBuying(null);
    }
  }

  const configuredProviders = (providers ?? []).filter((p) => p.configured);
  const notConfigured = (providers ?? []).filter((p) => !p.configured);
  const visibleNumbers = numbers?.filter((n) => filter === "all" || n.provider === filter) ?? null;
  // The country list follows the carrier tab: "All carriers" shows every country, a carrier shows only its own.
  const visibleCountries = countries.filter((c) => filter === "all" || !c.providers || c.providers.includes(filter));
  const perMonth = t("telephony.buy.perMonth", "/mo");
  const onPurchase = t("telephony.buy.priceOnPurchase", "Price on purchase");

  return (
    <GlassDialog
      open
      onClose={onClose}
      icon={PhoneCall}
      width="max-w-[720px]"
      title={t("telephony.buy.title", "Buy Phone Numbers")}
      subtitle={
        providers
          ? `${t("telephony.buy.subtitle", "Numbers available from")} ${(configuredProviders.length ? configuredProviders : providers).map((p) => p.label).join(", ")}`
          : t("telephony.buy.subtitleLoading", "Loading available numbers…")
      }
      footer={
        <button type="button" onClick={onClose} className={glassButtonCls}>
          {t("common.close", "Close")}
        </button>
      }
    >
      {setupError && <ErrorNote>{setupError}</ErrorNote>}

      {providers &&
        notConfigured.map((p) => (
          <ErrorNote key={p.key}>
            {`${p.label} ${t("telephony.buy.notConfigured", "isn't set up yet. Ask your admin to add")} ${p.missing.join(", ")}.`}
          </ErrorNote>
        ))}

      {providerErrors.map((e) => (
        <ErrorNote key={e.provider}>{`${e.label}: ${e.message}`}</ErrorNote>
      ))}

      {anyConfigured && (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[220px_1fr]">
            <SelectField icon={Globe} value={country} onChange={setCountry}>
              {visibleCountries.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </SelectField>
            <IconField icon={Search}>
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                inputMode="numeric"
                autoComplete="off"
                placeholder={t("telephony.buy.searchPlaceholder", "Search by digits, e.g. 415")}
                aria-label={t("telephony.buy.searchPlaceholder", "Search by digits, e.g. 415")}
                className={fieldBase}
              />
            </IconField>
          </div>

          {configuredProviders.length > 1 && (
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t("telephony.buy.carrier", "Carrier")}>
              {[{ key: "all", label: t("telephony.buy.allCarriers", "All carriers") }, ...configuredProviders].map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => selectCarrier(p.key)}
                  aria-pressed={filter === p.key}
                  className={cn(
                    "h-8 rounded-full border px-3 text-[12.5px] max-sm:h-10 max-sm:px-4 font-semibold transition-colors",
                    filter === p.key
                      ? "border-accent-violet-500 bg-accent-violet-500/15 text-accent-violet-500"
                      : "border-white/80 bg-white/55 text-ink-muted hover:bg-white"
                  )}
                >
                  {p.label}
                </button>
              ))}
            </div>
          )}

          {buyError && <ErrorNote>{buyError}</ErrorNote>}

          <ul className="scrollbar-thin -mx-1 flex max-h-[380px] min-h-[160px] list-none flex-col gap-2 overflow-y-auto px-1 py-1">
            {numbers === null && !searchError && (
              <li className="flex items-center justify-center gap-2 py-10 text-sm text-ink-muted">
                <Loader2 size={16} className="animate-spin" /> {t("telephony.buy.searching", "Searching…")}
              </li>
            )}
            {searchError && (
              <li>
                <ErrorNote>{searchError}</ErrorNote>
              </li>
            )}
            {visibleNumbers?.length === 0 && !searchError && (
              <li className="py-10 text-center text-sm text-ink-muted">
                {t("telephony.buy.noNumbers", "No numbers available for this search.")}
              </li>
            )}
            {visibleNumbers?.map((n) => {
              const rowKey = `${n.provider}:${n.number}`;
              const isConfirming = confirming === rowKey;
              const isBuying = buying === rowKey;
              const where = [n.locality, n.region].filter(Boolean).join(", ");
              return (
                <li
                  key={rowKey}
                  className={cn(
                    "flex flex-wrap items-center gap-3.5 rounded-2xl border p-3 transition-colors",
                    isConfirming
                      ? "border-accent-violet-500/45 bg-accent-violet-500/[0.07]"
                      : "border-white/80 bg-white/55"
                  )}
                >
                  <FlagTile number={n.number} size={40} />
                  <div className="min-w-0 flex-1 basis-[200px]">
                    <p className="flex flex-wrap items-center gap-2 font-mono text-[14.5px] font-bold text-ink">
                      {n.number}
                      <span className="rounded-full border border-accent-violet-500/25 bg-accent-violet-500/10 px-2 py-0.5 font-sans text-[11px] font-semibold text-accent-violet-500">
                        {n.providerLabel}
                      </span>
                    </p>
                    <p className="truncate text-[12.5px] text-ink-muted">
                      {[where, n.numberType].filter(Boolean).join(" · ") || n.country}
                    </p>
                    {n.needsVerification && (
                      <p className="mt-0.5 flex items-center gap-1 text-[12px] text-status-warning-text">
                        <ShieldAlert size={12} /> {t("telephony.buy.needsVerification", "Needs identity/address verification (KYC). It cannot make calls until the carrier approves it.")}
                      </p>
                    )}
                    {n.minimumCommitmentMonths ? (
                      <p className="mt-0.5 text-[12px] text-ink-muted">
                        {`${t("telephony.buy.minimum", "Minimum")} ${n.minimumCommitmentMonths} ${t("telephony.buy.months", "months")}${n.monthlyFee !== null ? `, ${t("telephony.buy.atLeast", "at least")} ${formatFee(n.monthlyFee * n.minimumCommitmentMonths, n.currency, "", onPurchase)}` : ""}`}
                      </p>
                    ) : null}
                  </div>
                  <div className="text-right">
                    <p className="text-[13.5px] font-semibold text-ink">{formatFee(n.monthlyFee, n.currency, perMonth, onPurchase)}</p>
                    {n.setupFee ? (
                      <p className="text-[12px] text-ink-muted">
                        + {formatFee(n.setupFee, n.currency, "", onPurchase)} {t("telephony.buy.setup", "setup")}
                      </p>
                    ) : null}
                  </div>
                  {isConfirming ? (
                    <div className="flex w-full flex-wrap items-center justify-end gap-2.5 border-t border-accent-violet-500/15 pt-2.5">
                      <span className="mr-auto flex items-center gap-1.5 text-[12.5px] text-ink">
                        <AlertTriangle size={14} className="text-status-warning" />
                        {`${t("telephony.buy.confirmCharge", "This buys the number and charges your account.")} (${n.providerLabel})`}
                      </span>
                      <button type="button" onClick={() => setConfirming(null)} disabled={isBuying} className={cn(glassButtonCls, "h-10")}>
                        {t("common.cancel", "Cancel")}
                      </button>
                      <button type="button" onClick={() => handleBuy(n.number, n.provider, n.monthlyFee, n.currency)} disabled={isBuying} className={cn(primaryButtonCls, "h-10")}>
                        {isBuying && <Loader2 size={15} className="animate-spin" />}
                        {t("telephony.buy.confirmBuy", "Confirm & Buy")}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setBuyError(null);
                        setConfirming(rowKey);
                      }}
                      disabled={buying !== null}
                      className={cn(primaryButtonCls, "h-10 px-4")}
                    >
                      <Plus size={15} /> {t("telephony.buy.add", "Add")}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </GlassDialog>
  );
}

function ErrorNote({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="rounded-[12px] border border-[#ef4444]/25 bg-[#ef4444]/10 px-3.5 py-2.5 text-[13px] text-status-danger-text">
      {children}
    </p>
  );
}
