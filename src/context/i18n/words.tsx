import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { Language, TranslationKey } from "@/context/i18n/types";

/** The words of a page in both languages; one that is missing shows its key. */
export type Words = Record<Language, Partial<Record<TranslationKey, string>>>;

interface I18nCtx {
  lang: Language;
  setLang: (l: Language) => void;
  t: (k: TranslationKey) => string;
  toggleLang: () => void;
}
const I18nContext = createContext<I18nCtx | null>(null);

const LANG_STORAGE_KEY = "teetangart.lang";

/**
 * `?lang=` in the link, else what the visitor chose before, else Khmer for
 * people in Cambodia (whose phones are often set to English) and for browsers
 * in Khmer, else English.
 */
export function firstLang(): Language {
  if (typeof window === "undefined") return "en";
  const known = (value: string | null) => (value === "en" || value === "km" ? value : null);
  const asked = known(new URLSearchParams(window.location.search).get("lang"));
  try {
    // Kept, or the next page would go back to guessing.
    if (asked) window.localStorage.setItem(LANG_STORAGE_KEY, asked);
    const stored = known(window.localStorage.getItem(LANG_STORAGE_KEY));
    if (stored) return stored;
  } catch {
    // Storage unavailable: go by the link or the browser.
    if (asked) return asked;
  }
  if (/^km\b/i.test(navigator.languages?.[0] ?? navigator.language ?? "")) return "km";
  return Intl.DateTimeFormat().resolvedOptions().timeZone === "Asia/Phnom_Penh" ? "km" : "en";
}

/** The language with only the words given; most pages use `I18nProvider`, which has all. */
export function WordsProvider({ words, children }: { words: Words; children: ReactNode }) {
  const [lang, show] = useState<Language>(firstLang);
  const t = useCallback((k: TranslationKey) => words[lang][k] ?? k, [lang, words]);
  // Only a choice is kept; a guess is made again next time.
  const setLang = useCallback((next: Language) => {
    show(next);
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, next);
    } catch {
      // Ignore storage failures (private mode, quota).
    }
  }, []);
  const toggleLang = useCallback(() => setLang(lang === "en" ? "km" : "en"), [lang, setLang]);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const value = useMemo(() => ({ lang, setLang, t, toggleLang }), [lang, setLang, t, toggleLang]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nCtx {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useI18n must be within I18nProvider");
  return ctx;
}
