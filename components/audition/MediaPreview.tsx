import React, { useEffect } from "react";
import { useVideoPlayer, VideoView } from "expo-video";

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
  const player = useVideoPlayer(url, (p) => {
    p.staysActiveInBackground = false;
    if (autoPlay) p.play();
  });
  useEffect(() => {
    if (!startSeconds) return;
    let applied = false;
    function seekWhenReady() {
      if (!applied && player.status === "readyToPlay") {
        applied = true;
        player.currentTime = Math.min(startSeconds, player.duration || startSeconds);
      }
    }
    const subscription = player.addListener("statusChange", seekWhenReady);
    seekWhenReady();
    return () => subscription.remove();
  }, [player, startSeconds]);
  return (
    <VideoView
      player={player}
      contentFit="contain"
      nativeControls
      style={{
        width: "100%",
        height: contentType.startsWith("video/") ? 225 : 110,
        borderRadius: 8,
      }}
    />
  );
}
