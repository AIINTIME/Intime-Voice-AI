export const locales = [
  "en-US",
  "en-GB",
  "hi",
  "bn",
  "ta",
  "te",
  "mr",
  "es",
  "fr",
  "de",
] as const;

export type Locale = (typeof locales)[number];

export const defaultLocale: Locale = "en-US";

export const localeLabels: Record<Locale, string> = {
  "en-US": "English (US)",
  "en-GB": "English (UK)",
  hi: "Hindi",
  bn: "Bengali",
  ta: "Tamil",
  te: "Telugu",
  mr: "Marathi",
  es: "Spanish",
  fr: "French",
  de: "German",
};

export const languageOptions = locales.map((value) => ({
  value,
  label: localeLabels[value],
}));
