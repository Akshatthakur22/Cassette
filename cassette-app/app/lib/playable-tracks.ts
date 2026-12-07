import { prisma } from "@/app/lib/prisma";

interface TrackLike {
  provider: string;
  providerTrackId: string;
  mediaAssetId?: string | null;
}

/**
 * Make every track on a tape playable for the listener.
 *
 * Songs are saved as "media_asset" tracks that wait for a background job to
 * download the audio into R2. When that job hasn't produced a READY file, the
 * listener would otherwise get silence. Those tracks are served as plain
 * YouTube tracks instead, using the video id stored on the asset, so they
 * play through the YouTube embed. READY assets keep streaming from R2.
 */
export async function withPlayableTracks<T extends TrackLike>(tracks: T[]): Promise<T[]> {
  const assetIds = tracks
    .filter((t) => t.provider === "media_asset")
    .map((t) => t.mediaAssetId ?? t.providerTrackId)
    .filter(Boolean);

  if (assetIds.length === 0) return tracks;

  const assets = await prisma.mediaAsset.findMany({
    where: { id: { in: assetIds } },
    select: { id: true, status: true, provider: true, providerTrackId: true },
  });
  const byId = new Map(assets.map((a) => [a.id, a]));

  return tracks.map((track) => {
    if (track.provider !== "media_asset") return track;
    const asset = byId.get(track.mediaAssetId ?? track.providerTrackId);
    if (!asset || asset.status === "READY" || asset.provider !== "youtube") return track;
    return {
      ...track,
      provider: "youtube",
      providerTrackId: asset.providerTrackId,
      mediaAssetId: null,
    };
  });
}
