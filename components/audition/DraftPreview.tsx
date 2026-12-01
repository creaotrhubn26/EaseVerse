import React, { useEffect, useRef, useState } from "react";
import { Text, TextInput, View } from "react-native";
import type { AuditionDraft, DraftSource } from "@/lib/audition-drafts";
import { openAuditionDraft } from "@/lib/audition-media";
import { canTrimAudition, trimAuditionCopy } from "@/lib/audition-trim";
import MediaPreview from "./MediaPreview";
import { Action, styles } from "./StudioControls";

export default function DraftPreview({
  scope,
  draft,
  disabled,
  autoPlay,
  onSave,
  onError,
}: {
  scope: string;
  draft: AuditionDraft;
  disabled: boolean;
  autoPlay?: boolean;
  onSave: (input: DraftSource) => Promise<void>;
  onError: (s: string) => void;
}) {
  const [url, setUrl] = useState(""),
    [failure, setFailure] = useState(""),
    [edit, setEdit] = useState(false);
  const [start, setStart] = useState("0"),
    [end, setEnd] = useState(""),
    [working, setWorking] = useState(false);
  const job = useRef<AbortController | null>(null);
  useEffect(() => {
    let alive = true,
      release: undefined | (() => void);
    void openAuditionDraft(scope, draft)
      .then((value) => {
        if (!alive) {
          value.release();
          return;
        }
        release = value.release;
        setUrl(value.url);
      })
      .catch((e) => {
        if (alive) setFailure(e.message);
      });
    return () => {
      alive = false;
      job.current?.abort();
      release?.();
    };
  }, [scope, draft]);
  async function saveCopy() {
    const a = Number(start.replace(",", ".")),
      b = Number(end.replace(",", "."));
    if (
      !start.trim() ||
      !end.trim() ||
      !Number.isFinite(a) ||
      !Number.isFinite(b) ||
      a < 0 ||
      b <= a
    ) {
      onError("Skriv et start- og sluttidspunkt i sekunder.");
      return;
    }
    if (job.current) return;
    setWorking(true);
    const controller = new AbortController();
    job.current = controller;
    try {
      const copy = await trimAuditionCopy(
        url,
        draft.filename,
        draft.contentType,
        a,
        b,
        controller.signal,
      );
      try {
        if (!controller.signal.aborted) await onSave({ ...copy.source, durationSec: b - a });
      } finally {
        copy.release();
      }
      if (!controller.signal.aborted) setEdit(false);
    } catch (err) {
      if (!controller.signal.aborted) onError((err as Error).message);
    } finally {
      job.current = null;
      if (!controller.signal.aborted) setWorking(false);
    }
  }
  if (failure) return <Text style={styles.error}>{failure}</Text>;
  if (!url) return <Text style={styles.muted}>Åpner opptaket …</Text>;
  return (
    <View style={{ gap: 8 }}>
      <MediaPreview url={url} contentType={draft.contentType} autoPlay={autoPlay} />
      {canTrimAudition(draft.contentType) && !disabled && (
        <Action
          disabled={disabled || working}
          label={
            edit
              ? "Lukk trimming"
              : draft.contentType.startsWith("video/")
                ? "Trim videokopi"
                : "Trim lydkopi"
          }
          onPress={() => setEdit(!edit)}
        />
      )}
      {edit && (
        <View style={{ gap: 8 }}>
          <View style={styles.actions}>
            <Text style={styles.text}>Fra sek.</Text>
            <TextInput
              accessibilityLabel="Starttid i sekunder"
              style={styles.input}
              keyboardType="decimal-pad"
              value={start}
              onChangeText={setStart}
            />
            <Text style={styles.text}>Til sek.</Text>
            <TextInput
              accessibilityLabel="Sluttid i sekunder"
              style={styles.input}
              keyboardType="decimal-pad"
              value={end}
              onChangeText={setEnd}
            />
          </View>
          <Action
            disabled={disabled || working}
            label={working ? "Lagrer utsnitt …" : "Lagre trimmet kopi"}
            onPress={() => void saveCopy()}
          />
        </View>
      )}
    </View>
  );
}
