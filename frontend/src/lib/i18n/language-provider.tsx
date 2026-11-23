"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { defaultLocale, locales, type Locale } from "./config";
import enUS from "./locales/en-US.json";

const messageModules: Record<Locale, () => Promise<{ default: Messages }>> = {
  "en-US": () => Promise.resolve({ default: enUS as Messages }),
  "en-GB": () => import("./locales/en-GB.json").then((m) => ({ default: m.default as Messages })),
  hi: () => import("./locales/hi.json").then((m) => ({ default: m.default as Messages })),
  bn: () => import("./locales/bn.json").then((m) => ({ default: m.default as Messages })),
  ta: () => import("./locales/ta.json").then((m) => ({ default: m.default as Messages })),
  te: () => import("./locales/te.json").then((m) => ({ default: m.default as Messages })),
  mr: () => import("./locales/mr.json").then((m) => ({ default: m.default as Messages })),
  es: () => import("./locales/es.json").then((m) => ({ default: m.default as Messages })),
  fr: () => import("./locales/fr.json").then((m) => ({ default: m.default as Messages })),
  de: () => import("./locales/de.json").then((m) => ({ default: m.default as Messages })),
};

type Messages = { [key: string]: string | Messages };

const STORAGE_KEY = "intime-locale";

function lookup(messages: Messages, key: string): string | undefined {
  let node: string | Messages = messages;
  for (const part of key.split(".")) {
    if (typeof node !== "object" || node === null || !(part in node)) return undefined;
    node = node[part];
  }
  return typeof node === "string" ? node : undefined;
}

interface LanguageContextValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: (key: string, fallback?: string) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(defaultLocale);
  const [messages, setMessages] = useState<Messages>(enUS as Messages);
  const [fallbackMessages] = useState<Messages>(enUS as Messages);

  useEffect(() => {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored && (locales as readonly string[]).includes(stored)) {
      setLocaleState(stored as Locale);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    messageModules[locale]().then(({ default: loaded }) => {
      if (!cancelled) setMessages(loaded);
    });
    return () => {
      cancelled = true;
    };
  }, [locale]);

  const setLocale = (next: Locale) => {
    setLocaleState(next);
    window.localStorage.setItem(STORAGE_KEY, next);
  };

  const t = useMemo(() => {
    return (key: string, fallback?: string) =>
      lookup(messages, key) ?? lookup(fallbackMessages, key) ?? fallback ?? key;
  }, [messages, fallbackMessages]);

  const value: LanguageContextValue = { locale, setLocale, t };

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error("useLanguage must be used within LanguageProvider");
  return ctx;
}

export function useT() {
  return useLanguage().t;
}
