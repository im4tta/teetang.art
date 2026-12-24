import { useState, useEffect, useRef, type CSSProperties } from "react";
import { Link } from "react-router-dom";
import { REPO_URL } from "@/services/config";
import { preloadEditorPage, preloadEditorWhenIdle } from "@/pages/editorLoader";
import { preloadPlatePage } from "@/pages/plateLoader";
import { preloadCityPage } from "@/pages/cityLoader";
import { homeEn, homeKm } from "@/context/i18n/home";
import { useI18n, WordsProvider } from "@/context/i18n/words";
import CitySearch from "@/components/home/CitySearch";

import { readDraftTitle } from "@/context/posterDraft";
import WhatsNew from "@/components/home/WhatsNew";
import "@/styles/home-page.css";
import {
  Sparkles,
  MapPin,
  Sun,
  Moon,
  MousePointer2,
  ExternalLink,
  Map as MapIcon,
  Languages,
  QrCode,
  ArrowRight,
  Zap,
  Menu,
  Globe2,
  Store,
  MapPinned,
  Mountain,
  X,
  Box,
  Layers,
  Palette,
  type LucideIcon,
} from "lucide-react";

/** Starts loading the page a link leads to as soon as someone points at or focuses it. */
function preloadFor(target: EventTarget) {
  if (!(target instanceof Element)) return;
  if (target.closest('a[href^="/create"]')) preloadEditorPage();
  if (target.closest('a[href^="/plate"]')) preloadPlatePage();
  if (target.closest('a[href^="/city"], .home-search')) preloadCityPage();
}

/** Everything there is to make, each with its picture in /assets/features. */
const TOOLS = [
  { to: "/city", picture: "city", Icon: Layers },
  { to: "/create", picture: "poster", Icon: MousePointer2 },
  { to: "/area", picture: "area", Icon: MapPinned, fresh: true },
  { to: "/shop", picture: "shop", Icon: Store, fresh: true },
  { to: "/plate", picture: "plate", Icon: Mountain },
  { to: "/relief", picture: "relief", Icon: Globe2 },
  { to: "/plate/studio", picture: "studio", Icon: Box },
  { to: "/relief/studio", picture: "relief-studio", Icon: Palette },
] as const satisfies readonly {
  to: string;
  picture: string;
  Icon: LucideIcon;
  fresh?: boolean;
}[];

const provincesData = [
  { kh: "ភ្នំពេញ", en: "Phnom Penh" },
  { kh: "សៀមរាប", en: "Siem Reap" },
  { kh: "បាត់ដំបង", en: "Battambang" },
  { kh: "កំពត", en: "Kampot" },
  { kh: "កែប", en: "Kep" },
  { kh: "ព្រះសីហនុ", en: "Preah Sihanouk" },
  { kh: "កំពង់ចាម", en: "Kampong Cham" },
  { kh: "តាកែវ", en: "Takeo" },
  { kh: "មណ្ឌលគីរី", en: "Mondulkiri" },
  { kh: "រតនគីរី", en: "Ratanakiri" },
  { kh: "កំពង់ធំ", en: "Kampong Thom" },
  { kh: "កណ្ដាល", en: "Kandal" },
  { kh: "កំពង់ឆ្នាំង", en: "Kampong Chhnang" },
  { kh: "កំពង់ស្ពឺ", en: "Kampong Speu" },
  { kh: "កោះកុង", en: "Koh Kong" },
  { kh: "ក្រចេះ", en: "Kratie" },
  { kh: "ព្រៃវែង", en: "Prey Veng" },
  { kh: "ពោធិ៍សាត់", en: "Pursat" },
  { kh: "ស្ទឹងត្រែង", en: "Stung Treng" },
  { kh: "ស្វាយរៀង", en: "Svay Rieng" },
  { kh: "បន្ទាយមានជ័យ", en: "Banteay Meanchey" },
  { kh: "ឧត្តរមានជ័យ", en: "Oddar Meanchey" },
  { kh: "ព្រះវិហារ", en: "Preah Vihear" },
  { kh: "ប៉ៃលិន", en: "Pailin" },
  { kh: "ត្បូងឃ្មុំ", en: "Tbong Khmum" },
];

const showcaseSamples = [
  {
    src: "/assets/phnom_penh_copper.webp",
    title: "Phnom Penh",
    city: "Phnom Penh",
    theme: "copper",
    badge: "Copper",
    badgeColor: "#D4AF37",
    badgePopDelay: "0s",
    badgeBeatDelay: "0s",
  },
  {
    src: "/assets/phnom-penh-paris-ruby.webp",
    title: "Phnom Penh & Paris",
    city: "Phnom Penh",
    theme: "ruby",
    badge: "Ruby",
    badgeColor: "#E8453C",
    badgePopDelay: "0.12s",
    badgeBeatDelay: "0.3s",
  },
  {
    src: "/assets/phnom_penh_japanese_ink.webp",
    title: "Phnom Penh",
    city: "Phnom Penh",
    theme: "japanese-ink",
    badge: "Japanese Ink",
    badgeColor: "#3B82F6",
    badgePopDelay: "0.24s",
    badgeBeatDelay: "0.6s",
  },
  {
    src: "/assets/phnom_penh_tonle_sap.webp",
    title: "Tonle Sap",
    city: "Phnom Penh",
    theme: "tonle_sap",
    badge: "Tonle Sap",
    badgeColor: "#48B8A0",
    badgePopDelay: "0.36s",
    badgeBeatDelay: "0.9s",
  },
] as const;

const HOME_THEME_KEY = "teetangart.homeTheme";

/** The visitor's last choice, else their device's light/dark setting. */
function readPrefersDark(): boolean {
  try {
    const stored = localStorage.getItem(HOME_THEME_KEY);
    if (stored === "dark" || stored === "light") return stored === "dark";
  } catch {
    // Storage unavailable; fall back to the device setting.
  }
  return !window.matchMedia("(prefers-color-scheme: light)").matches;
}

const CARDS = [
  { icon: MapIcon, title: "home.card.editor", text: "home.card.editor.text" },
  { icon: Languages, title: "home.card.letters", text: "home.card.letters.text" },
  { icon: QrCode, title: "home.card.qr", text: "home.card.qr.text" },
] as const;

function CarouselFeatured() {
  const { t } = useI18n();
  const [idx, setIdx] = useState(0);
  const [isPaused, setIsPaused] = useState(false);

  useEffect(() => {
    if (isPaused || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => setIdx((current) => (current + 1) % CARDS.length), 5000);
    return () => window.clearInterval(timer);
  }, [isPaused]);

  return (
    <div
      className="home-carousel"
      role="region"
      aria-roledescription="carousel"
      aria-label="Creator features"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocusCapture={() => setIsPaused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setIsPaused(false);
      }}
    >
      <div className="home-carousel-track" style={{ transform: `translateX(-${idx * 100}%)` }}>
        {CARDS.map((card, i) => {
          const IC = card.icon;
          return (
            <div key={i} className="home-carousel-card" aria-hidden={i !== idx}>
              <div className="home-carousel-icon-box">
                <IC size={22} />
              </div>
              <h3 className="home-carousel-title">{t(card.title)}</h3>
              <p className="home-carousel-desc">{t(card.text)}</p>
            </div>
          );
        })}
      </div>
      <div className="home-carousel-dots" aria-label="Choose a feature">
        {CARDS.map((card, i) => (
          <button
            key={card.title}
            type="button"
            className={`home-carousel-dot${i === idx ? " active" : ""}`}
            onClick={() => setIdx(i)}
            aria-label={`Show ${t(card.title)}`}
            aria-current={i === idx ? "true" : undefined}
          />
        ))}
        <button
          type="button"
          className="home-carousel-toggle"
          onClick={() => setIsPaused((paused) => !paused)}
          aria-label={isPaused ? "Play carousel" : "Pause carousel"}
        >
          {isPaused ? "Play" : "Pause"}
        </button>
      </div>
    </div>
  );
}

const scrollToTop = () => window.scrollTo({ top: 0, behavior: "smooth" });

function LanguageButton({ className = "" }) {
  const { lang, toggleLang } = useI18n();
  return (
    <button
      type="button"
      className={`home-theme-toggle home-lang-toggle ${className}`}
      onClick={toggleLang}
      aria-label={lang === "en" ? "Switch to Khmer" : "ប្ដូរទៅអង់គ្លេស"}
    >
      <Languages size={18} aria-hidden="true" /> {lang === "en" ? "ខ្មែរ" : "English"}
    </button>
  );
}

function Home() {
  const { t, lang } = useI18n();
  const [isDark, setIsDark] = useState(readPrefersDark);
  const [draftTitle] = useState(readDraftTitle);
  const [isNavOpen, setIsNavOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const navRef = useRef<HTMLElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!isNavOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setIsNavOpen(false);
      menuButtonRef.current?.focus();
    };
    const handlePointerDown = (event: PointerEvent) => {
      if (!navRef.current?.contains(event.target as Node)) setIsNavOpen(false);
    };
    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("pointerdown", handlePointerDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("pointerdown", handlePointerDown);
    };
  }, [isNavOpen]);

  const triggerToast = (msg: string) => {
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    setToast(msg);
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 2500);
  };

  const handleThemeToggle = () => {
    const next = !isDark;
    setIsDark(next);
    try {
      localStorage.setItem(HOME_THEME_KEY, next ? "dark" : "light");
    } catch {
      // Not remembered; the toggle still works for this visit.
    }
    triggerToast(t(next ? "home.theme.dark" : "home.theme.light"));
  };

  useEffect(() => preloadEditorWhenIdle(), []);

  // Scroll-triggered reveal animations
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("home-section-reveal-active");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.1, rootMargin: "0px 0px -40px 0px" },
    );

    const sections = document.querySelectorAll("[data-reveal]");
    sections.forEach((s) => observer.observe(s));
    return () => observer.disconnect();
  }, []);

  return (
    <div
      className={`home-page${isDark ? "" : " light-theme"}`}
      onPointerOver={(event) => preloadFor(event.target)}
      onFocusCapture={(event) => preloadFor(event.target)}
    >
      {/* Toast */}
      {toast && (
        <div className="home-toast" id="toast-notification" role="status" aria-live="polite">
          <Sparkles className="home-toast-icon" />
          <span>{toast}</span>
        </div>
      )}

      {/* Vertical tag */}
      <div className="home-vertical-tag">The Land of Smiles • កម្ពុជា</div>

      {/* Navigation */}
      <nav ref={navRef} className="home-nav" aria-label="Main navigation">
        <div className="container home-nav-container">
          <Link to="/" className="home-logo-area" aria-label="TeeTang Art home">
            <div className="home-logo-icon">
              <MapPin size={20} />
            </div>
            <span className="home-logo-text">
              TEE<span style={{ color: "var(--home-color-gold)" }}>TANG</span>.ART
              <span className="home-logo-kh">ទីតាំង</span>
            </span>
          </Link>

          <LanguageButton className="home-lang-toggle--bar" />
          <button
            ref={menuButtonRef}
            type="button"
            className="home-mobile-menu-btn"
            onClick={() => setIsNavOpen((open) => !open)}
            aria-expanded={isNavOpen}
            aria-controls="home-navigation"
            aria-label={isNavOpen ? "Close navigation" : "Open navigation"}
          >
            {isNavOpen ? <X size={24} /> : <Menu size={24} />}
          </button>

          <div id="home-navigation" className={`home-nav-menu${isNavOpen ? " is-open" : ""}`}>
            <a href="#tools" className="home-nav-item" onClick={() => setIsNavOpen(false)}>
              {t("home.nav.tools")}
            </a>
            <a href="#whats-new" className="home-nav-item" onClick={() => setIsNavOpen(false)}>
              {t("updates.whatsNew")}
            </a>
            <a href="#studio" className="home-nav-item" onClick={() => setIsNavOpen(false)}>
              {t("home.nav.try")}
            </a>
            <a href="#features" className="home-nav-item" onClick={() => setIsNavOpen(false)}>
              {t("home.nav.features")}
            </a>
            <a href="#usecases" className="home-nav-item" onClick={() => setIsNavOpen(false)}>
              {t("home.nav.uses")}
            </a>
            <LanguageButton />
            <button
              type="button"
              className="home-theme-toggle"
              onClick={handleThemeToggle}
              aria-label={isDark ? "Use light theme" : "Use dark theme"}
            >
              {isDark ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <Link to="/create" className="home-cta-button" onClick={() => setIsNavOpen(false)}>
              <Sparkles size={16} /> {t("home.nav.create")}
            </Link>
          </div>
        </div>
      </nav>

      {/* Hero */}
      <section className="home-hero">
        <div className="container">
          <h1 className="home-hero-title">
            {t("home.title.1")} <em>{t("home.title.2")}</em>
          </h1>
          <p className="home-hero-desc">{t("home.lead")}</p>
          <CitySearch />

          <nav id="tools" className="home-tools" aria-labelledby="home-tools-title">
            <h2 id="home-tools-title" className="home-tools__title">
              {t("home.tools")}
            </h2>
            <ul>
              {TOOLS.map(({ to, picture, Icon, ...tool }) => (
                <li key={to}>
                  <Link to={to} className="home-tool">
                    <img
                      src={`/assets/features/${picture}.webp`}
                      alt=""
                      width={720}
                      height={468}
                      loading="lazy"
                      decoding="async"
                    />
                    {"fresh" in tool && (
                      <span className="home-tool__new">{t("home.tools.new")}</span>
                    )}
                    <span className="home-tool__name">
                      <Icon size={18} aria-hidden="true" />
                      {picture === "poster" && draftTitle
                        ? t("home.continue").replace("{name}", draftTitle)
                        : t(`home.go.${picture}`)}
                    </span>
                    <span className="home-tool__text">{t(`home.go.${picture}.text`)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <div className="home-badge">
            <span className="home-badge-dot" />
            <span>{t("home.free")}</span>
          </div>
        </div>
      </section>

      {/* Stats */}
      <section className="home-stats-bar" data-reveal>
        <div className="container home-stats-grid">
          <div className="home-stat-cell">
            <span className="home-stat-num">{t("home.stat.eight")}</span>
            <span className="home-stat-label">{t("home.stat.frames")}</span>
          </div>
          <div className="home-stat-cell">
            <span className="home-stat-num">{t("home.stat.many")}</span>
            <span className="home-stat-label">{t("home.stat.colours")}</span>
          </div>
          <div className="home-stat-cell">
            <span className="home-stat-num">{t("home.stat.world")}</span>
            <span className="home-stat-label">{t("home.stat.places")}</span>
          </div>
        </div>
      </section>

      {/* Studio CTA */}
      <WhatsNew />

      <section id="studio" className="home-steps-section" data-reveal>
        <div className="container">
          <div className="home-section-header">
            <p className="home-section-sub">{t("home.try.text")}</p>
          </div>

          {/* Sample Gallery */}
          <div className="home-sample-grid">
            {showcaseSamples.map((sample) => (
              <div key={sample.src} className="home-sample-card">
                <div className="home-sample-frame">
                  <img
                    src={sample.src}
                    alt={sample.title}
                    className="home-sample-image"
                    width={720}
                    height={1018}
                    decoding="async"
                    loading="lazy"
                  />
                  {/* Lively beating theme badge on image */}
                  <span
                    className="home-sample-badge"
                    style={
                      {
                        "--home-sample-badge-color": sample.badgeColor,
                        "--home-sample-pop-delay": sample.badgePopDelay,
                        "--home-sample-beat-delay": sample.badgeBeatDelay,
                      } as CSSProperties
                    }
                  >
                    <Sparkles size={11} />
                    {sample.badge}
                  </span>
                </div>
                <h3 className="home-sample-title">{sample.title}</h3>
                <Link
                  to={`/create?city=${encodeURIComponent(sample.city)}&theme=${sample.theme}`}
                  className="home-btn home-btn-primary home-sample-button"
                >
                  <Zap size={14} /> {t("home.sample.make")}
                </Link>
              </div>
            ))}
          </div>

          {/* Quick Create Buttons */}
          <div
            style={{
              display: "flex",
              justifyContent: "center",
              flexWrap: "wrap",
              gap: 12,
              marginBottom: 32,
            }}
          >
            {[
              { label: t("home.quick.1"), city: "Phnom Penh", theme: "copper", icon: MapPin },
              {
                label: t("home.quick.2"),
                city: "Phnom Penh",
                theme: "ruby",
                icon: Sparkles,
              },
              { label: t("home.quick.3"), city: "Kampot", theme: "japanese-ink", icon: Zap },
              {
                label: t("home.quick.4"),
                city: "Phnom Penh",
                theme: "tonle_sap",
                icon: MapPin,
              },
            ].map((quick, i) => {
              const Icon = quick.icon;
              return (
                <Link
                  key={i}
                  to={`/create?city=${encodeURIComponent(quick.city)}&theme=${quick.theme}`}
                  className="home-btn home-btn-primary"
                  style={{ padding: "10px 18px", fontSize: 13 }}
                >
                  <Icon size={14} /> {quick.label}
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {/* Features */}
      <section id="features" className="home-features" data-reveal>
        <div className="container">
          <div className="home-section-header">
            <span className="home-section-tag">{t("home.features")}</span>
            <h2 className="home-section-h">{t("home.features.title")}</h2>
            <p className="home-section-sub">{t("home.features.text")}</p>
          </div>

          <CarouselFeatured />
        </div>
      </section>

      {/* Steps */}
      <section id="steps" className="home-steps-section" data-reveal>
        <div className="container">
          <div className="home-section-header">
            <span className="home-section-tag">{t("home.steps")}</span>
            <h2 className="home-section-h">{t("home.steps.title")}</h2>
            <p className="home-section-sub">{t("home.steps.text")}</p>
          </div>

          <div className="home-steps-grid">
            {[
              {
                num: "01",
                title: t("home.step.1"),
                desc: t("home.step.1.desc"),
              },
              {
                num: "02",
                title: t("home.step.2"),
                desc: t("home.step.2.desc"),
              },
              {
                num: "03",
                title: t("home.step.3"),
                desc: t("home.step.3.desc"),
              },
            ].map((s, i) => (
              <div key={i} className="home-step-card">
                <div className="home-step-num">{s.num}</div>
                <h3 className="home-step-h">{s.title}</h3>
                <p className="home-step-desc">{s.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Use Cases */}
      <section id="usecases" className="home-features" data-reveal>
        <div className="container">
          <div className="home-section-header">
            <span className="home-section-tag">{t("home.uses")}</span>
            <h2 className="home-section-h">{t("home.uses.title")}</h2>
            <p className="home-section-sub">{t("home.uses.text")}</p>
          </div>

          <div className="home-usecase-grid">
            {[
              {
                color: "#e74c3c",
                tag: t("home.use.1"),
                kh: t("home.use.1.kh"),
                desc: t("home.use.1.desc"),
              },
              {
                color: "var(--home-color-gold)",
                tag: t("home.use.2"),
                kh: t("home.use.2.kh"),
                desc: t("home.use.2.desc"),
              },
              {
                color: "#2e86de",
                tag: t("home.use.3"),
                kh: t("home.use.3.kh"),
                desc: t("home.use.3.desc"),
              },
              {
                color: "#2ed573",
                tag: t("home.use.4"),
                kh: t("home.use.4.kh"),
                desc: t("home.use.4.desc"),
              },
            ].map((uc, i) => (
              <div key={i} className="home-uc-card">
                <div className="home-uc-header">
                  <div className="home-uc-dot" style={{ backgroundColor: uc.color }} />
                  <div className="home-uc-tag">{uc.tag}</div>
                </div>
                <div className="home-uc-kh">{uc.kh}</div>
                <p className="home-uc-desc">{uc.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Provinces */}
      <section className="home-provinces-section" data-reveal>
        <div className="container">
          <div className="home-section-header">
            <span className="home-section-tag">Kingdom Of Wonder</span>
            <h2 className="home-section-h">{t("home.provinces")}</h2>
            <p className="home-section-sub">{t("home.provinces.text")}</p>
          </div>

          <div className="home-provinces-container">
            {provincesData.map((prov) => (
              <Link
                key={prov.en}
                to={`/create?city=${encodeURIComponent(prov.en)}`}
                className="home-province-chip"
                aria-label={`Create a map for ${prov.en}`}
              >
                {lang === "km" ? prov.kh : prov.en}
                <ArrowRight size={13} aria-hidden="true" />
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Community */}
      <section className="home-community-banner" data-reveal>
        <div className="container">
          <h2 className="home-banner-h">{t("home.community")}</h2>
          <p className="home-banner-sub">{t("home.community.text")}</p>
          <div style={{ display: "flex", justifyContent: "center", flexWrap: "wrap", gap: 16 }}>
            <a
              href={REPO_URL}
              target="_blank"
              rel="noreferrer"
              className="home-btn home-btn-github"
            >
              <ExternalLink size={20} /> {t("home.community.go")}
            </a>
            <Link to="/create" className="home-btn home-btn-primary">
              <Sparkles size={20} /> {t("home.start")}
            </Link>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="home-footer">
        <div className="container home-footer-container">
          <div className="home-footer-left">
            {t("home.footer.made")} · <a href="https://teetang.art">teetang.art</a> ·{" "}
            {t("home.footer.built")}{" "}
            <a href="https://imeta.cam" target="_blank" rel="noreferrer">
              imeta.cam
            </a>{" "}
            · MIT License ·{" "}
            <a href={REPO_URL} target="_blank" rel="noreferrer">
              GitHub
            </a>
          </div>
          <div className="home-footer-right">© 2026 Tee Tang Art</div>
        </div>
      </footer>

      <button type="button" className="home-gotop" onClick={scrollToTop} aria-label="Go to top">
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="m18 15-6-6-6 6" />
        </svg>
      </button>
    </div>
  );
}

/** Without the rest of the site's, which would double what a first visit downloads. */
const HOME_WORDS = { en: homeEn, km: homeKm };

export default function HomePage() {
  return (
    <WordsProvider words={HOME_WORDS}>
      <Home />
    </WordsProvider>
  );
}
