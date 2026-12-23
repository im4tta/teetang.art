import type { ReactNode } from "react";
import { en } from "@/context/i18n/en";
import { km } from "@/context/i18n/km";
import { WordsProvider } from "@/context/i18n/words";

export { useI18n } from "@/context/i18n/words";

const ALL = { en, km };

export function I18nProvider({ children }: { children: ReactNode }) {
  return <WordsProvider words={ALL}>{children}</WordsProvider>;
}
