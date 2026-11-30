import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Colors from "@/constants/colors";
import { AUTH_CONFIGURED } from "@/lib/use-app-user";
import { TakeWaveform, type TakeWaveformHandle } from "@/components/TakeWaveform";
import { formatTimestamp } from "@/lib/parse-timestamps";
import {
  bufferDurationSec,
  bufferToWavBlob,
  buildCompBuffer,
  downloadWavBlob,
  playBuffer,
} from "@/lib/stitch-comp";
import {
  fetchTakeRanking,
  fetchTakeSections,
  resolveCompSourceUrl,
  getComp,
  saveCompSegments,
  uploadCompExport,
  type CompRecord,
  type CompSegment,
  type DetectedSection,
  type TakeRanking,
  type CompSourceTake,
} from "@/lib/takes-client";

type Segment = { takeId: string; startSec: number; endSec: number; sectionLabel?: string };

type CompWaveformProps = Omit<React.ComponentPropsWithoutRef<typeof TakeWaveform>, "audioUrl"> & {
  take: CompSourceTake;
  getToken: () => Promise<string | null>;
};

const CompWaveform = React.forwardRef<TakeWaveformHandle, CompWaveformProps>(function CompWaveform(
  { take, getToken, ...props }, ref,
) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    setUrl(null);
    setFailed(false);
    void getToken().then(token => resolveCompSourceUrl(take, token)).then(
      value => { if (active) setUrl(value); },
      () => { if (active) setFailed(true); },
    );
    return () => { active = false; };
  }, [take, getToken]);
  if (failed) return <Text style={styles.error}>Waveform unavailable.</Text>;
  return url ? <TakeWaveform ref={ref} audioUrl={url} {...props} /> : null;
});

export default function CompScreen() {
  if (!AUTH_CONFIGURED) return null;
  return <CompInner />;
}

function CompInner() {
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { useAuth } = require("@/lib/creatorhub-auth") as typeof import("@/lib/creatorhub-auth");
  const { getToken } = useAuth();
  const [comp, setComp] = useState<CompRecord | null>(null);
  const [serverSegments, setServerSegments] = useState<CompSegment[]>([]);
  const [segments, setSegments] = useState<Segment[]>([]);
  const [takes, setTakes] = useState<CompSourceTake[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const waveformRefs = useRef<Map<string, TakeWaveformHandle | null>>(new Map());
  const [ranking, setRanking] = useState<TakeRanking | null>(null);
  const [sectionsByTake, setSectionsByTake] = useState<Map<string, DetectedSection[]>>(new Map());

  useEffect(() => {
    if (takes.length === 0) return;
    let cancelled = false;
    void (async () => {
      const token = await getToken();
      const results = await Promise.all(
        takes.map(async (t) => {
          try {
            const r = await fetchTakeSections(token, t.id);
            return [t.id, r.sections] as const;
          } catch {
            return [t.id, [] as DetectedSection[]] as const;
          }
        }),
      );
      if (cancelled) return;
      const map = new Map<string, DetectedSection[]>();
      for (const [id, secs] of results) map.set(id, secs);
      setSectionsByTake(map);
    })();
    return () => {
      cancelled = true;
    };
  }, [takes, getToken]);

  useEffect(() => {
    if (!comp?.externalTrackId) return;
    let cancelled = false;
    void (async () => {
      try {
        const token = await getToken();
        const r = await fetchTakeRanking(token, comp.externalTrackId!);
        if (!cancelled) setRanking(r);
      } catch {
        /* ignore */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [comp?.externalTrackId, getToken]);

  const [previewing, setPreviewing] = useState(false);
  const [previewBusy, setPreviewBusy] = useState(false);
  const previewHandleRef = useRef<{ stop: () => void } | null>(null);
  const [previewDuration, setPreviewDuration] = useState<number | null>(null);

  const [exporting, setExporting] = useState(false);
  const [sendingToCompanion, setSendingToCompanion] = useState(false);
  const [companionStatus, setCompanionStatus] = useState<string | null>(null);

  async function renderCurrentPlan() {
    setError(null);
    const token = await getToken();
    // Refresh membership and private playback tickets for each render, including unsaved edits.
    const data = await getComp(token, String(id));
    return buildCompBuffer(segments, data.takes, take => resolveCompSourceUrl(take, token));
  }

  async function handleSendToCompanion() {
    if (segments.length === 0 || !comp) return;
    setSendingToCompanion(true);
    setCompanionStatus(null);
    try {
      const buffer = await renderCurrentPlan();
      const wav = bufferToWavBlob(buffer);
      const safeName = (comp.name || "comp").replace(/[^a-zA-Z0-9-_]+/g, "_").slice(0, 60);
      const filename = `${safeName}-comp.wav`;
      const token = await getToken();
      await uploadCompExport({ compId: comp.id, filename, blob: wav, token });
      setCompanionStatus(
        "Sent — the companion will drop it into your Pro Tools Audio Files folder within a few seconds.",
      );
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSendingToCompanion(false);
    }
  }

  async function handleExportWav() {
    if (segments.length === 0 || !comp) return;
    setExporting(true);
    try {
      const buffer = await renderCurrentPlan();
      const wav = bufferToWavBlob(buffer);
      const safeName = (comp.name || "comp").replace(/[^a-zA-Z0-9-_]+/g, "_").slice(0, 60);
      downloadWavBlob(wav, `${safeName}-comp.wav`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setExporting(false);
    }
  }

  async function handlePreview() {
    if (previewing) {
      previewHandleRef.current?.stop();
      previewHandleRef.current = null;
      setPreviewing(false);
      return;
    }
    if (segments.length === 0) return;
    setPreviewBusy(true);
    try {
      const buffer = await renderCurrentPlan();
      setPreviewDuration(bufferDurationSec(buffer));
      const handle = playBuffer(buffer);
      previewHandleRef.current = handle;
      setPreviewing(true);
      handle.node.onended = () => {
        previewHandleRef.current = null;
        setPreviewing(false);
      };
    } catch (err) {
      console.warn("preview failed:", err);
      setError((err as Error).message);
    } finally {
      setPreviewBusy(false);
    }
  }

  useEffect(() => () => previewHandleRef.current?.stop(), []);

  function autoFillFromAI() {
    const s = ranking?.suggestion;
    if (!s) return;
    setSegments([{ takeId: s.takeId, startSec: s.startSec, endSec: s.endSec, sectionLabel: s.sectionLabel }]);
  }

  const dirty = useMemo(() => {
    if (segments.length !== serverSegments.length) return true;
    return segments.some((s, i) => {
      const r = serverSegments[i];
      return r.takeId !== s.takeId || r.startSec !== s.startSec || r.endSec !== s.endSec;
    });
  }, [segments, serverSegments]);

  const reload = useCallback(async () => {
    if (!id) return;
    try {
      const token = await getToken();
      const data = await getComp(token, String(id));
      setComp(data.comp);
      setServerSegments(data.segments);
      setSegments(
        data.segments.map((s) => ({
          takeId: s.takeId,
          startSec: s.startSec,
          endSec: s.endSec,
          sectionLabel: s.sectionLabel ?? undefined,
        })),
      );
      setTakes(data.takes);
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [getToken, id]);

  useEffect(() => {
    void reload();
  }, [reload]);

  function addSegmentFromTake(take: CompSourceTake) {
    setSegments((prev) => [
      ...prev,
      {
        takeId: take.id,
        startSec: 0,
        endSec: take.durationSec || 4,
      },
    ]);
  }

  function removeSegment(i: number) {
    setSegments((prev) => prev.filter((_, idx) => idx !== i));
  }

  function moveSegment(i: number, dir: -1 | 1) {
    setSegments((prev) => {
      const next = [...prev];
      const j = i + dir;
      if (j < 0 || j >= next.length) return prev;
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  }

  async function handleSave() {
    if (!comp) return;
    setSaving(true);
    try {
      const token = await getToken();
      const fresh = await saveCompSegments(token, comp.id, segments);
      setServerSegments(fresh);
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  function takeForId(id: string): CompSourceTake | undefined {
    return takes.find((t) => t.id === id);
  }

  function playSegment(seg: Segment) {
    const wave = waveformRefs.current.get(seg.takeId);
    if (!wave) return;
    wave.loopRegion(seg.startSec, seg.endSec);
  }

  if (loading) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top + 32, alignItems: "center" }]}>
        <ActivityIndicator color={Colors.textTertiary} />
      </View>
    );
  }
  if (!comp) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top + 16, padding: 16 }]}>
        <Text style={styles.error}>{error || "Comp not found."}</Text>
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={{
        paddingTop: insets.top + 16,
        paddingBottom: insets.bottom + 32,
        paddingHorizontal: 16,
        gap: 14,
      }}
    >
      <View style={styles.headerRow}>
        <Pressable onPress={() => router.back()} hitSlop={8}>
          <Ionicons name="chevron-back" size={22} color={Colors.textPrimary} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.eyebrow}>Comp</Text>
          <Text style={styles.title} numberOfLines={1}>
            {comp.name}
          </Text>
        </View>
        {Platform.OS === "web" && segments.length > 0 ? (
          <>
            <Pressable
              onPress={handlePreview}
              disabled={previewBusy}
              style={[styles.previewBtn, previewBusy && { opacity: 0.5 }]}
              accessibilityRole="button"
              accessibilityLabel={previewing ? "Stop preview" : "Play comp preview"}
            >
              <Ionicons
                name={previewing ? "stop" : "play"}
                size={12}
                color={Colors.gradientStart}
              />
              <Text style={styles.previewBtnText}>
                {previewBusy ? "Building…" : previewing ? "Stop" : "Preview"}
                {previewDuration ? ` (${formatTimestamp(previewDuration)})` : ""}
              </Text>
            </Pressable>
            <Pressable
              onPress={handleExportWav}
              disabled={exporting}
              style={[styles.previewBtn, exporting && { opacity: 0.5 }]}
              accessibilityRole="button"
              accessibilityLabel="Export comp as WAV"
            >
              <Ionicons name="cloud-download" size={12} color={Colors.gradientStart} />
              <Text style={styles.previewBtnText}>{exporting ? "Exporting…" : "Export WAV"}</Text>
            </Pressable>
            <Pressable
              onPress={handleSendToCompanion}
              disabled={sendingToCompanion}
              style={[styles.previewBtn, sendingToCompanion && { opacity: 0.5 }]}
              accessibilityRole="button"
              accessibilityLabel="Send comp to Pro Tools companion"
            >
              <Ionicons name="send" size={12} color={Colors.gradientStart} />
              <Text style={styles.previewBtnText}>
                {sendingToCompanion ? "Sending…" : "Send to Pro Tools"}
              </Text>
            </Pressable>
          </>
        ) : null}
        <Pressable
          onPress={handleSave}
          disabled={!dirty || saving}
          style={[styles.saveBtn, (!dirty || saving) && { opacity: 0.4 }]}
          accessibilityRole="button"
          accessibilityLabel="Save comp"
        >
          <Text style={styles.saveBtnText}>{saving ? "…" : dirty ? "Save" : "Saved"}</Text>
        </Pressable>
      </View>

      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      {companionStatus ? <Text style={styles.companionStatus}>{companionStatus}</Text> : null}

      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Text style={styles.sectionLabel}>Comp plan ({segments.length} segment{segments.length === 1 ? "" : "s"})</Text>
        {ranking?.suggestion ? (
          <Pressable
            onPress={autoFillFromAI}
            style={styles.aiBtn}
            accessibilityRole="button"
            accessibilityLabel="Auto-fill comp from AI ranking"
          >
            <Ionicons name="sparkles" size={11} color={Colors.gradientMid} />
            <Text style={styles.aiBtnText}>AI fill</Text>
          </Pressable>
        ) : null}
      </View>
      {segments.length === 0 ? (
        <Text style={styles.empty}>Empty — add segments from a take below.</Text>
      ) : (
        segments.map((seg, i) => {
          const take = takeForId(seg.takeId);
          return (
            <View key={`${seg.takeId}-${i}`} style={styles.segmentRow}>
              <Text style={styles.segmentIdx}>{i + 1}</Text>
              <View style={{ flex: 1 }}>
                <Text style={styles.segmentTake} numberOfLines={1}>
                  {take?.filename || seg.takeId}
                </Text>
                <Text style={styles.segmentRange}>
                  {formatTimestamp(seg.startSec)} → {formatTimestamp(seg.endSec)}
                  {seg.sectionLabel ? ` · ${seg.sectionLabel}` : ""}
                </Text>
              </View>
              <Pressable onPress={() => playSegment(seg)} style={styles.smallBtn}>
                <Ionicons name="play" size={11} color={Colors.gradientStart} />
              </Pressable>
              <Pressable onPress={() => moveSegment(i, -1)} disabled={i === 0} style={[styles.smallBtn, i === 0 && { opacity: 0.3 }]}>
                <Ionicons name="arrow-up" size={11} color={Colors.textSecondary} />
              </Pressable>
              <Pressable
                onPress={() => moveSegment(i, 1)}
                disabled={i === segments.length - 1}
                style={[styles.smallBtn, i === segments.length - 1 && { opacity: 0.3 }]}
              >
                <Ionicons name="arrow-down" size={11} color={Colors.textSecondary} />
              </Pressable>
              <Pressable onPress={() => removeSegment(i)} style={styles.smallBtn}>
                <Ionicons name="trash" size={11} color={Colors.dangerUnderline} />
              </Pressable>
            </View>
          );
        })
      )}

      <Text style={styles.sectionLabel}>Takes ({takes.length}) — pick sections by dragging on a waveform</Text>
      {takes.map((take) => (
        <View key={take.id} style={styles.takeBlock}>
          <View style={styles.takeHeader}>
            <Text style={styles.takeName} numberOfLines={1}>{take.filename}</Text>
            {(() => {
              const r = ranking?.ranked.find((x) => x.takeId === take.id);
              if (!r) return null;
              const isTop = ranking?.ranked[0]?.takeId === take.id;
              return (
                <Text style={[styles.scoreBadge, isTop && styles.scoreBadgeTop]}>
                  {isTop ? "★ " : ""}score {r.score}
                </Text>
              );
            })()}
            <Pressable
              onPress={() => addSegmentFromTake(take)}
              style={styles.addBtn}
              accessibilityRole="button"
              accessibilityLabel="Append entire take to comp"
            >
              <Ionicons name="add" size={12} color="#fff" />
              <Text style={styles.addBtnText}>Append</Text>
            </Pressable>
          </View>
          {Platform.OS === "web" && take.storageUrl ? (
            <>
              <CompWaveform
                ref={(node) => {
                  waveformRefs.current.set(take.id, node);
                }}
                take={take}
                getToken={getToken}
                regions={segments
                  .filter((s) => s.takeId === take.id)
                  .map((s, i) => ({
                    start: s.startSec,
                    end: s.endSec,
                    label: `${i + 1}`,
                    color: Colors.gradientStart,
                  }))}
                markers={(sectionsByTake.get(take.id) ?? []).map((sec) => ({
                  seconds: sec.startSec,
                  label: sec.label,
                  color: Colors.gradientMid,
                }))}
                height={48}
                enableDragCreate
                onRegionDrawn={(start, end) => {
                  setSegments((prev) => [
                    ...prev,
                    { takeId: take.id, startSec: start, endSec: end },
                  ]);
                }}
              />
              {(sectionsByTake.get(take.id)?.length ?? 0) > 0 ? (
                <View style={styles.sectionRow}>
                  {sectionsByTake.get(take.id)?.map((sec, i) => (
                    <Pressable
                      key={`${sec.label}-${i}`}
                      onPress={() =>
                        setSegments((prev) => [
                          ...prev,
                          {
                            takeId: take.id,
                            startSec: sec.startSec,
                            endSec: sec.endSec,
                            sectionLabel: sec.label,
                          },
                        ])
                      }
                      style={styles.sectionChip}
                      accessibilityRole="button"
                      accessibilityLabel={`Add ${sec.label} from this take`}
                    >
                      <Text style={styles.sectionChipText}>+ {sec.label}</Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}
            </>
          ) : null}
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  eyebrow: {
    color: Colors.textTertiary,
    fontFamily: "Inter_600SemiBold",
    fontSize: 11,
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  title: { color: Colors.textPrimary, fontFamily: "Inter_700Bold", fontSize: 20, marginTop: 1 },
  saveBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: Colors.gradientStart,
  },
  saveBtnText: { color: "#fff", fontFamily: "Inter_700Bold", fontSize: 13 },
  previewBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Colors.gradientStart + "66",
    backgroundColor: Colors.surface,
  },
  previewBtnText: { color: Colors.gradientStart, fontFamily: "Inter_700Bold", fontSize: 12 },
  sectionLabel: {
    color: Colors.textTertiary,
    fontFamily: "Inter_600SemiBold",
    fontSize: 11,
    textTransform: "uppercase",
    letterSpacing: 0.6,
    marginTop: 6,
  },
  empty: { color: Colors.textTertiary, fontFamily: "Inter_500Medium", fontSize: 12, fontStyle: "italic" },
  segmentRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    padding: 10,
    borderRadius: 9,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.gradientStart + "44",
  },
  segmentIdx: {
    color: Colors.gradientStart,
    fontFamily: "Inter_700Bold",
    fontSize: 13,
    width: 18,
  },
  segmentTake: { color: Colors.textPrimary, fontFamily: "Inter_600SemiBold", fontSize: 12 },
  segmentRange: { color: Colors.textTertiary, fontFamily: "Inter_500Medium", fontSize: 11, marginTop: 1 },
  smallBtn: {
    width: 26,
    height: 26,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: Colors.borderGlass,
    backgroundColor: Colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  takeBlock: {
    padding: 10,
    borderRadius: 12,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.borderGlass,
    gap: 6,
  },
  takeHeader: { flexDirection: "row", alignItems: "center", gap: 8 },
  takeName: { flex: 1, color: Colors.textPrimary, fontFamily: "Inter_600SemiBold", fontSize: 13 },
  addBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 7,
    backgroundColor: Colors.gradientStart,
  },
  addBtnText: { color: "#fff", fontFamily: "Inter_700Bold", fontSize: 11 },
  error: { color: Colors.dangerUnderline, fontFamily: "Inter_500Medium", fontSize: 12 },
  aiBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: Colors.gradientMid + "55",
    backgroundColor: Colors.surface,
  },
  aiBtnText: { color: Colors.gradientMid, fontFamily: "Inter_700Bold", fontSize: 11 },
  scoreBadge: {
    color: Colors.textTertiary,
    fontFamily: "Inter_600SemiBold",
    fontSize: 10,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: Colors.borderGlass,
  },
  scoreBadgeTop: {
    color: Colors.gradientMid,
    borderColor: Colors.gradientMid + "55",
    backgroundColor: Colors.gradientMid + "11",
  },
  sectionRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  sectionChip: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: Colors.gradientMid + "55",
    backgroundColor: Colors.surface,
  },
  sectionChipText: {
    color: Colors.gradientMid,
    fontFamily: "Inter_700Bold",
    fontSize: 10,
  },
  companionStatus: {
    color: Colors.successUnderline,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    backgroundColor: Colors.successUnderline + "10",
    borderRadius: 8,
    padding: 10,
    borderWidth: 1,
    borderColor: Colors.successUnderline + "44",
  },
});
