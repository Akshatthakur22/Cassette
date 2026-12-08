import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getTapeByPublicId } from "@/app/actions/tape";
import { ImagePreloader } from "@/app/components/ImagePreloader";
import TapeViewClient from "@/app/components/TapeViewClient";
import { SITE_URL } from "@/app/lib/site";
import { getStableImageNumber } from "@/app/lib/accessibility";

// Opt out of static optimization for this dynamic route
export const dynamic = 'force-dynamic';
export const revalidate = 0; // Don't cache

interface Props {
  params: Promise<{ publicId: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  try {
    const { publicId } = await params;
    const tape = await getTapeByPublicId(publicId);

    if (!tape) {
      return { title: "Tape not found — CASSETTE" };
    }

    const title = `A tape was made for you ❤️`;
    const description = tape.senderName
      ? `A digital mixtape from ${tape.senderName}.`
      : "Open your tape on CASSETTE.";

    const domain = SITE_URL;
    const ogImage = new URL(`/api/og-image`, domain);
    ogImage.searchParams.set("title", tape.title ?? title);
    ogImage.searchParams.set("recipient", tape.recipientName ?? "You");
    ogImage.searchParams.set("sender", tape.senderName);
    ogImage.searchParams.set("style", tape.style);

    // Enable indexing for public tapes only
    const isPublic = tape.visibility === "public";

    return {
      title,
      description,
      alternates: isPublic ? { canonical: `${domain}/t/${publicId}` } : undefined,
      robots: { 
        index: isPublic, 
        follow: isPublic,
        "max-snippet": -1,
        "max-image-preview": "large",
        "max-video-preview": -1,
      },
      openGraph: {
        title,
        description,
        type: "website",
        images: [
          {
            url: ogImage.toString(),
            width: 1200,
            height: 630,
            alt: title,
          },
        ],
      },
      twitter: {
        card: "summary_large_image",
        title,
        description,
        images: [ogImage.toString()],
      },
      keywords: isPublic ? [
        "digital mixtape",
        "cassette",
        tape.senderName,
        tape.recipientName || "mixtape",
        tape.title || "tape",
        "music",
        "playlist",
        "emotional",
      ] : undefined,
    };
  } catch (error) {
    console.error("Error generating metadata:", error);
    return { title: "CASSETTE — Digital mixtapes" };
  }
}

export default async function TapePage({ params }: Props) {
  let tapePath = "/";
  try {
    const { publicId } = await params;
    tapePath = `/t/${publicId}`;
    console.log(`[TapePage] Starting render for publicId: ${publicId}`);
    
    const tape = await getTapeByPublicId(publicId);

    if (!tape) {
      console.log(`[TapePage] No tape found for publicId: ${publicId}`);
      return (
        <TapeFallback
          kicker="Tape not found"
          title="This tape no longer exists."
          body="It may have been deleted by its creator, or the link isn't quite right."
          actions={[{ href: "/create", label: "Make your own tape", primary: true }]}
        />
      );
    }

    console.log(`[TapePage] Tape found:`, {
      id: tape.id,
      title: tape.title,
      status: tape.status,
      trackCount: tape.tracks?.length || 0,
      tracks: tape.tracks?.map(t => ({
        id: t.id,
        title: t.title,
        providerTrackId: t.providerTrackId,
        side: t.side,
      }))
    });

    // Ensure tape object is serializable
    const serializedTape = {
      ...tape,
      createdAt: tape.createdAt.toISOString(),
      updatedAt: tape.updatedAt.toISOString(),
      deletedAt: tape.deletedAt?.toISOString() || null,
      tracks: tape.tracks.map(track => ({
        ...track,
        createdAt: track.createdAt ? (typeof track.createdAt === 'string' ? track.createdAt : track.createdAt.toISOString()) : new Date().toISOString(),
        // Ensure all fields are properly set
        id: track.id,
        tapeId: track.tapeId,
        side: track.side,
        position: track.position,
        title: track.title,
        artist: track.artist || null,
        thumbnailUrl: track.thumbnailUrl || null,
        provider: track.provider || "youtube",
        providerTrackId: track.providerTrackId,
        personalNote: track.personalNote || null,
        durationSec: track.durationSec || null,
      }))
    };

    const backgroundImageNumber = getStableImageNumber(publicId, 20);
    const preloadImages = [
      { src: `/images/optimized/${backgroundImageNumber}.png`, format: "png" as const },
      { src: "/images/optimized/14.png", format: "png" as const },
    ];

    console.log(`[TapePage] Rendering TapeViewClient`);
    return (
      <>
        <ImagePreloader images={preloadImages} />
        <TapeViewClient tape={serializedTape as any} />
      </>
    );
  } catch (error) {
    console.error(`[TapePage] Fatal error:`, error);
    return (
      <TapeFallback
        kicker="Tape jam"
        title="Something went wrong."
        body="We couldn't load this tape. Give it another try in a moment."
        detail={process.env.NODE_ENV === "development" ? (error instanceof Error ? error.message : "Unknown error") : undefined}
        actions={[
          { href: tapePath, label: "Try again", primary: true },
          { href: "/", label: "Go home" },
        ]}
      />
    );
  }
}

/* ─── Server-rendered fallback (matches the paper theme of the tape view) ── */
function TapeFallback({
  kicker,
  title,
  body,
  detail,
  actions,
}: {
  kicker: string;
  title: string;
  body: string;
  detail?: string;
  actions: { href: string; label: string; primary?: boolean }[];
}) {
  return (
    <main
      className="flex min-h-screen flex-col items-center justify-center px-6 text-center text-ink"
      style={{ background: "var(--color-paper)" }}
    >
      <div className="relative z-10 flex max-w-sm flex-col items-center">
        <p className="m-0 mb-3 font-mono text-[11px] font-bold uppercase tracking-[0.28em] text-muted">{kicker}</p>
        <h1
          className="m-0 text-[30px] italic text-ink"
          style={{ fontFamily: "'Playfair Display', Georgia, serif", fontWeight: 700, lineHeight: 1.15 }}
        >
          {title}
        </h1>
        <p className="m-0 mt-3 text-[15px] leading-relaxed text-ink-muted">{body}</p>
        {detail && <p className="m-0 mt-2 font-mono text-xs text-muted opacity-70">{detail}</p>}
        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          {actions.map((a) => (
            <a key={a.label} href={a.href} className={a.primary ? "btn-primary" : "btn-ghost"} style={{ textDecoration: "none" }}>
              {a.label}
            </a>
          ))}
        </div>
      </div>
    </main>
  );
}
