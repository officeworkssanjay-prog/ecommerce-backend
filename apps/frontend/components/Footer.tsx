"use client";

import type { CSSProperties } from "react";
import Link from "next/link";
import { NewsletterForm } from "@/components/NewsletterForm";
import { useStore } from "@/context/StoreContext";
import type { Navigation } from "@/lib/types";

const socialClass = "flex h-9 w-9 items-center justify-center rounded-full border border-gold text-gold transition-colors hover:bg-gold hover:text-ink-deep";

const socials = [
  {
    label: "Instagram",
    field: "instagramUrl",
    icon: (
      <svg className="h-4 w-4 fill-none stroke-current stroke-2" viewBox="0 0 24 24" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
        <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
        <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
      </svg>
    ),
  },
  {
    label: "Facebook",
    field: "facebookUrl",
    icon: (
      <svg className="h-4 w-4 fill-current" viewBox="0 0 24 24" aria-hidden>
        <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />
      </svg>
    ),
  },
  {
    label: "YouTube",
    field: "youtubeUrl",
    icon: (
      <svg className="h-4 w-4 fill-current" viewBox="0 0 24 24" aria-hidden>
        <path d="M22.54 6.42a2.78 2.78 0 0 0-1.94-2C18.88 4 12 4 12 4s-6.88 0-8.6.46a2.78 2.78 0 0 0-1.94 2A29 29 0 0 0 1 11.75a29 29 0 0 0 .46 5.33A2.78 2.78 0 0 0 3.4 19c1.72.46 8.6.46 8.6.46s6.88 0 8.6-.46a2.78 2.78 0 0 0 1.94-2 29 29 0 0 0 .46-5.25 29 29 0 0 0-.46-5.33z" />
        <polygon points="9.75 15.02 15.5 11.75 9.75 8.48 9.75 15.02" className="fill-ink-deep" />
      </svg>
    ),
  },
] as const;

/** Links and texts are managed in the admin panel (Footer). */
export function Footer({ columns, settings }: Navigation["footer"]) {
  const links = socials.flatMap((s) => {
    const href = settings?.[s.field];
    return href ? [{ ...s, href }] : [];
  });
  const payments = settings?.paymentMethods ?? [];
  const { siteName, content } = useStore();

  return (
    <footer className="w-full font-sans">
      <div className="bg-ink px-4 py-12 text-white sm:px-6 lg:px-8">
        <div className="mx-auto flex max-w-[1340px] flex-col items-center justify-between gap-8 md:flex-row">
          <div className="space-y-2 text-center md:text-left">
            {settings?.newsletterTitle && <h2 className="font-serif text-2xl font-bold text-white sm:text-3xl">{settings.newsletterTitle}</h2>}
            {settings?.newsletterText && <p className="max-w-lg text-sm text-white/60">{settings.newsletterText}</p>}
          </div>
          <NewsletterForm />
        </div>
      </div>

      <div className="bg-ink-deep px-4 pb-8 pt-16 text-white/60 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-[1340px]">
          <div className="grid grid-cols-2 gap-10 lg:grid-cols-[1.6fr_repeat(var(--footer-cols),1fr)]" style={{ "--footer-cols": Math.max(1, columns.length) } as CSSProperties}>
            <div className="col-span-2 space-y-5 lg:col-span-1">
              <Link href="/" className="inline-flex items-center gap-2.5">
                {content.brand.footerMark && <span aria-hidden className="h-7 w-7 rounded-full border-2 border-gold" />}
                <span className="font-serif text-2xl font-bold text-white">{settings?.brandName ?? siteName}</span>
              </Link>
              {settings?.tagline && <p className="max-w-xs text-sm leading-relaxed">{settings.tagline}</p>}
              <div className="flex gap-3">
                {links.map((s) => (
                  <a key={s.label} href={s.href} target="_blank" rel="noopener noreferrer" aria-label={s.label} className={socialClass}>
                    {s.icon}
                  </a>
                ))}
              </div>
            </div>
            {columns.map((col) => (
              <nav key={col.id} aria-label={col.label}>
                <h3 className="mb-4 text-sm font-bold text-white">{col.label}</h3>
                <ul className="space-y-2.5 text-sm">
                  {col.children?.map((l) => (
                    <li key={l.id}>
                      {l.url ? (
                        <Link href={l.url} className="transition-colors hover:text-gold">
                          {l.label}
                        </Link>
                      ) : (
                        <span>{l.label}</span>
                      )}
                    </li>
                  ))}
                </ul>
              </nav>
            ))}
          </div>

          <div className="mt-12 flex flex-col items-center justify-between gap-3 border-t border-white/10 pt-6 text-xs sm:flex-row">
            <p>
              © {new Date().getFullYear()} {settings?.copyright}
            </p>
            <ul className="flex flex-wrap items-center gap-x-5 gap-y-1" aria-label="Accepted payment methods">
              {payments.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </footer>
  );
}
