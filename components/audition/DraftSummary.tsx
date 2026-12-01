import React, { useEffect, useState } from "react";
import { Image, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import {
  auditionDurationLabel,
  auditionTakeLabel,
  type AuditionDraft,
  type AuditionTakeInfo,
} from "@/lib/audition-drafts";
import { loadAuditionTakeInfo } from "@/lib/audition-take-info";
import { styles } from "./StudioControls";

export default function DraftSummary({
  scope,
  draft,
}: {
  scope: string;
  draft: AuditionDraft;
}) {
  const [info, setInfo] = useState<AuditionTakeInfo>({});
  useEffect(() => {
    let mounted = true;
    setInfo({});
    void loadAuditionTakeInfo(scope, draft).then((value) => {
      if (mounted) setInfo(value);
    });
    return () => {
      mounted = false;
    };
  }, [scope, draft]);
  const image = info.thumbnailUri ?? draft.thumbnailUri;
  const duration = auditionDurationLabel(info.durationSec ?? draft.durationSec);
  const video = draft.contentType.startsWith("video/");
  const name = auditionTakeLabel(draft);
  const isCamera = /^Kamera\.(mov|mp4|webm)$/i.test(draft.filename);
  return (
    <View style={s.summary} testID={"audition-summary-" + draft.takeNumber}>
      <View style={s.thumb}>
        {image ? (
          <Image
            accessible={false}
            testID="audition-take-thumbnail"
            resizeMode="cover"
            style={s.image}
            source={{ uri: image }}
          />
        ) : (
          <Ionicons
            name={video ? "videocam-outline" : "musical-notes-outline"}
            size={24}
            color="#FF9C62"
          />
        )}
      </View>
      <View style={s.caption}>
        <Text accessibilityRole="header" style={styles.subtitle}>
          {duration ? name + " · " + duration : name}
        </Text>
        <Text style={styles.muted} numberOfLines={2}>
          {isCamera ? "Kameraopptak" : draft.filename}
        </Text>
      </View>
    </View>
  );
}
const s = StyleSheet.create({
  summary: { flexDirection: "row", gap: 12, alignItems: "center" },
  thumb: {
    width: 80,
    height: 58,
    borderRadius: 9,
    overflow: "hidden",
    backgroundColor: "#292429",
    alignItems: "center",
    justifyContent: "center",
  },
  image: { width: "100%", height: "100%" },
  caption: { flex: 1, gap: 2 },
});
