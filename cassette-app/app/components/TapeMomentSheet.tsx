"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { DISPLAY_FONT } from "@/app/lib/tape-format";

interface Action {
  label: string;
  onClick?: () => void;
  href?: string;
}

interface TapeMomentSheetProps {
  open: boolean;
  kicker: string;
  title: string;
  body?: string;
  art?: ReactNode;
  primary: Action;
  secondary?: Action;
  onDismiss: () => void;
  reduceMotion?: boolean;
}

/**
 * A "moment" in the listening ritual (Side A finished, tape finished).
 * Bottom sheet on phones — within thumb reach — and a centered card on larger screens.
 */
export default function TapeMomentSheet({
  open,
  kicker,
  title,
  body,
  art,
  primary,
  secondary,
  onDismiss,
  reduceMotion = false,
}: TapeMomentSheetProps) {
  const primaryRef = useRef<HTMLElement | null>(null);
  // Parents pass inline callbacks; keep the latest one without re-running the
  // open effect (which would steal focus back on every re-render).
  const onDismissRef = useRef(onDismiss);
  useEffect(() => {
    onDismissRef.current = onDismiss;
  }, [onDismiss]);

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => primaryRef.current?.focus(), 60);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onDismissRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(t);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const primaryClass =
    "btn-primary w-full text-[15px]";

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="moment"
          className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center sm:p-6"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25 }}
        >
          <div
            className="absolute inset-0"
            style={{ background: "rgba(28,20,10,0.42)", backdropFilter: "blur(6px)", WebkitBackdropFilter: "blur(6px)" }}
            onClick={onDismiss}
            aria-hidden="true"
          />

          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="tape-moment-title"
            initial={reduceMotion ? { opacity: 0 } : { y: 48, opacity: 0 }}
            animate={reduceMotion ? { opacity: 1 } : { y: 0, opacity: 1 }}
            exit={reduceMotion ? { opacity: 0 } : { y: 48, opacity: 0 }}
            transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
            className="paper-grain relative w-full overflow-hidden rounded-t-[28px] border border-hairline bg-warm-white px-6 pt-3 text-center sm:max-w-sm sm:rounded-[28px] sm:pt-8"
            style={{
              paddingBottom: "max(28px, calc(env(safe-area-inset-bottom) + 20px))",
              boxShadow: "0 -10px 40px rgba(28,20,10,0.18), 0 24px 60px rgba(28,20,10,0.18)",
            }}
          >
            {/* Grab handle (mobile only) */}
            <div className="mx-auto mb-5 h-1 w-10 rounded-full bg-hairline sm:hidden" aria-hidden="true" />

            <div className="relative z-[2] flex flex-col items-center">
              {art && <div className="mb-5">{art}</div>}

              <p className="m-0 mb-2 font-mono text-[11px] font-bold uppercase tracking-[0.28em] text-muted">{kicker}</p>
              <h2
                id="tape-moment-title"
                className="m-0 text-[28px] italic text-ink"
                style={{ fontFamily: DISPLAY_FONT, fontWeight: 700, lineHeight: 1.15 }}
              >
                {title}
              </h2>
              {body && <p className="m-0 mt-2.5 text-[15px] leading-relaxed text-ink-muted">{body}</p>}

              <div className="mt-7 flex w-full flex-col items-stretch gap-1.5">
                {primary.href ? (
                  <a
                    ref={(el) => {
                      primaryRef.current = el;
                    }}
                    href={primary.href}
                    onClick={primary.onClick}
                    className={primaryClass}
                    style={{ textDecoration: "none" }}
                  >
                    {primary.label}
                  </a>
                ) : (
                  <button
                    ref={(el) => {
                      primaryRef.current = el;
                    }}
                    type="button"
                    onClick={primary.onClick}
                    className={primaryClass}
                  >
                    {primary.label}
                  </button>
                )}
                {secondary && (
                  <button
                    type="button"
                    onClick={secondary.onClick}
                    className="w-full cursor-pointer rounded-full text-sm font-medium text-ink-muted transition-colors hover:bg-cream hover:text-ink"
                  >
                    {secondary.label}
                  </button>
                )}
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Small cassette illustration for the sheet, tinted with the tape's accent. */
export function MiniCassetteArt({ accentColor, side }: { accentColor: string; side: "A" | "B" }) {
  return (
    <svg width="96" height="64" viewBox="0 0 96 64" fill="none" aria-hidden="true">
      <rect x="2" y="2" width="92" height="60" rx="8" fill={accentColor} />
      <rect x="2" y="2" width="92" height="60" rx="8" fill="url(#mc-shade)" />
      <rect x="12" y="9" width="72" height="16" rx="3" fill="#FFFDF8" />
      <rect x="16" y="13" width="12" height="8" rx="2" fill="#1C140A" />
      <text x="22" y="19.5" textAnchor="middle" fontFamily="monospace" fontSize="7" fontWeight="700" fill="#FFFDF8">{side}</text>
      <path d="M32 17h46" stroke="#D9CDB8" strokeWidth="1.5" strokeLinecap="round" />
      <rect x="18" y="30" width="60" height="20" rx="10" fill="#1C140A" />
      <circle cx="30" cy="40" r="6.5" fill="#F5EFE0" />
      <circle cx="66" cy="40" r="6.5" fill="#F5EFE0" />
      <circle cx="30" cy="40" r="2.2" fill="#1C140A" />
      <circle cx="66" cy="40" r="2.2" fill="#1C140A" />
      <defs>
        <linearGradient id="mc-shade" x1="0" y1="0" x2="0" y2="64" gradientUnits="userSpaceOnUse">
          <stop stopColor="#fff" stopOpacity="0.18" />
          <stop offset="1" stopColor="#000" stopOpacity="0.18" />
        </linearGradient>
      </defs>
    </svg>
  );
}
