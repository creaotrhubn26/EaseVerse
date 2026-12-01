import React from "react";
export default function MediaPreview({
  url,
  contentType,
  autoPlay = false,
  startSeconds = 0,
}: {
  url: string;
  contentType: string;
  autoPlay?: boolean;
  startSeconds?: number;
}) {
  const seek = (event: React.SyntheticEvent<HTMLMediaElement>) => {
    const media = event.currentTarget;
    if (startSeconds > 0) media.currentTime = Math.min(startSeconds, Number.isFinite(media.duration) ? media.duration : startSeconds);
  };
  return contentType.startsWith("video/") ? (
    <video
      src={url}
      autoPlay={autoPlay}
      controls
      playsInline
      preload="metadata"
      onLoadedMetadata={seek}
      aria-label="Forhåndsvis opptak"
      style={{
        width: "100%",
        maxHeight: 340,
        background: "#08090B",
        borderRadius: 8,
      }}
    />
  ) : (
    <audio
      src={url}
      autoPlay={autoPlay}
      preload="metadata"
      onLoadedMetadata={seek}
      controls
      aria-label="Lytt til opptak"
      style={{ width: "100%" }}
    />
  );
}
