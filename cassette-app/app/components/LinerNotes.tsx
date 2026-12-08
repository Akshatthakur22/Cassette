"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { DISPLAY_FONT, HANDWRITING_FONT } from "@/app/lib/tape-format";

interface LinerNotesProps {
  dedication: string | null;
  senderName: string;
  recipientName: string;
  accentColor: string;
  defaultOpen?: boolean;
}

/** The tape's dedication, written on lined paper like the inside of a J-card. */
export default function LinerNotes({
  dedication,
  senderName,
  recipientName,
  accentColor,
  defaultOpen = true,
}: LinerNotesProps) {
  const [open, setOpen] = useState(defaultOpen);
  const text =
    dedication?.trim() ||
    `A mixtape made with love for ${recipientName}. Side A and Side B, songs and voice notes — press play whenever you're ready.`;

  return (
    <section
      aria-label="Liner notes"
      className="overflow-hidden rounded-[20px] border border-hairline bg-warm-white"
      style={{ boxShadow: "0 10px 30px rgba(80,40,0,0.07), 0 2px 6px rgba(80,40,0,0.05)" }}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="liner-notes-body"
        className="w-full cursor-pointer px-4 py-3.5 text-left transition-colors hover:bg-cream/50 sm:px-5"
        style={{ touchAction: "manipulation" }}
      >
        <span className="flex w-full items-center justify-between gap-3">
          <span className="flex min-w-0 items-center gap-3">
            <span
              aria-hidden="true"
              className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full"
              style={{ background: `${accentColor}1F`, color: accentColor }}
            >
              <EnvelopeIcon />
            </span>
            <span className="flex min-w-0 flex-col">
              <span className="font-mono text-[10px] font-bold uppercase tracking-[0.22em] text-muted">Liner notes</span>
              <span className="truncate text-[15px] italic text-ink" style={{ fontFamily: DISPLAY_FONT, fontWeight: 700 }}>
                A note from {senderName}
              </span>
            </span>
          </span>
          <motion.span
            aria-hidden="true"
            animate={{ rotate: open ? 180 : 0 }}
            transition={{ duration: 0.25 }}
            className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full border border-hairline-mid text-ink-soft"
          >
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
              <path d="M2.5 4.5L6 8l3.5-3.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </motion.span>
        </span>
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id="liner-notes-body"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <div className="border-t border-dashed border-hairline px-5 pb-6 pt-5 sm:px-6">
              <div
                className="relative pl-4"
                style={{ borderLeft: "1.5px solid rgba(196,80,58,0.28)" }}
              >
                <p
                  className="m-0 text-[17px] italic text-ink-soft sm:text-[18px]"
                  style={{ fontFamily: DISPLAY_FONT, lineHeight: 1.75, whiteSpace: "pre-line" }}
                >
                  &ldquo;{text}&rdquo;
                </p>
                <p
                  className="m-0 mt-3 text-right"
                  style={{ fontFamily: HANDWRITING_FONT, fontSize: 24, fontWeight: 700, color: "var(--color-terracotta)", lineHeight: 1.1 }}
                >
                  — with love, {senderName}
                </p>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}

function EnvelopeIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M3.5 6.5L12 13l8.5-6.5" />
    </svg>
  );
}
