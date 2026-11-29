"use client";
import { useEffect, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { LANGUAGE_COOKIE, translator, type Language } from "@/lib/i18n";
import { setLanguageAction } from "@/lib/language-action";
import { link } from "@/lib/url";

// On /sales, sector (an admin sector) narrows the page to its departments. The language button shows on every page; it saves the choice via a Server Action and revalidates in place so cached segments update without a full reload flash.
export function SalesToolbar({ sectors, language }: { sectors: { key: string; name: string }[]; language: Language }) {
  const router = useRouter();
  const sp = useSearchParams();
  const [pending, startTransition] = useTransition();
  const [sectorPending, startSectorTransition] = useTransition();
  const translate = translator(language);
  const onSales = usePathname().startsWith("/sales");
  const sector = sp.get("s") ?? "", month = sp.get("m");

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = language === "ar" ? "rtl" : "ltr";
  }, [language]);

  // On phones the language button lives in the account card (slot in the layout), not the top bar.
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const query = window.matchMedia("(max-width: 640px)");
    const update = () => setSlot(query.matches ? document.getElementById("rail-language-slot") : null);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  const chooseLanguage = () => {
    const next: Language = language === "ar" ? "en" : "ar";
    document.cookie = `${LANGUAGE_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
    document.documentElement.lang = next;
    document.documentElement.dir = next === "ar" ? "rtl" : "ltr";
    startTransition(async () => {
      await setLanguageAction(next);
    });
  };

  const languageButton = (
    <button
      className="btn"
      type="button"
      disabled={pending}
      aria-busy={pending}
      onClick={chooseLanguage}
      style={pending ? { opacity: 0.7 } : undefined}
    >
      {language === "ar" ? "English" : "العربية"}
    </button>
  );

  return (
    <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
      {onSales && (
        <label className="ctl" data-pending={sectorPending ? "true" : undefined} aria-busy={sectorPending}>
          <span>{translate("Sector")}</span>{" "}
          <select
            value={sector}
            onChange={(e) => {
              const next = link("/sales", { m: month ?? undefined, s: e.target.value || undefined });
              startSectorTransition(() => router.push(next));
            }}
          >
            <option value="">{translate("All sectors")}</option>
            {sectors.map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}
          </select>
          {sectorPending && <span className="ctl-spin" aria-hidden="true" />}
        </label>
      )}
      {slot ? createPortal(languageButton, slot) : languageButton}
    </div>
  );
}
