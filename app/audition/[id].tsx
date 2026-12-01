import { usePreventRemove } from "@react-navigation/native";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { randomUUID } from "expo-crypto";
import { Ionicons } from "@expo/vector-icons";
import { StudioHero } from "@/components/StudioSurface";
import Capture from "@/components/audition/Capture";
import DraftSummary from "@/components/audition/DraftSummary";
import DraftPreview from "@/components/audition/DraftPreview";
import MediaPreview from "@/components/audition/MediaPreview";
import { Action, styles } from "@/components/audition/StudioControls";
import { useAuth } from "@/lib/creatorhub-auth";
import { getProject, type ProjectRole } from "@/lib/projects-client";
import {
  AuditionRequestError,
  createAuditionUpload,
  getAudition,
  getAuditionPlayback,
  submitAudition,
  type Audition,
  type AuditionTake,
} from "@/lib/audition-client";
import {
  auditionDraftScope, auditionTakeLabel, auditionDeliveryFilename,
  auditionFileInfo,
  deliverAudition,
  mayReplaceAuditionAttempt,
  validateAuditionSelection,
  type AuditionDraft,
  type DraftSource,
  type PendingAudition,
} from "@/lib/audition-drafts";
import {
  listAuditionDrafts,
  removeAuditionDraft,
  saveAuditionDraft,
  uploadAuditionDraft,
} from "@/lib/audition-media";
import { goBackWithFallback } from "@/lib/navigation";

export default function AuditionRoute() {
  const { id, projectId, capture } = useLocalSearchParams<{
    id: string;
    projectId: string;
    capture?: string;
  }>();
  const { isLoaded, user } = useAuth();
  if (!isLoaded)
    return <ActivityIndicator accessibilityLabel="Åpner audition" />;
  if (
    !user ||
    typeof id !== "string" ||
    !id ||
    typeof projectId !== "string" ||
    !projectId
  ) {
    return (
      <View style={[styles.page, { padding: 24 }]}>
        <Text style={styles.text}>
          Åpne auditionen fra prosjektet ditt i Sound Room.
        </Text>
      </View>
    );
  }
  const scope = auditionDraftScope(user.id, projectId, id);
  return (
    <AuditionDetail
      key={scope}
      scope={scope}
      projectId={projectId}
      id={id}
      openCamera={capture === "1"}
    />
  );
}

const statusText = {
  open: "Åpen for opptak",
  submitted: "Sendt til produsenten",
  revision_requested: "Nytt opptak ønsket",
  approved: "Godkjent av produsenten",
  declined: "Avslått",
};
const dateText = (date: string) =>
  new Date(date).toLocaleString("nb-NO", {
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  });
function submissionRound(audition: Audition) {
  return (
    audition.submissions
      .map((x) => x.id)
      .sort()
      .join(",") || "first"
  );
}

function AuditionDetail({
  id,
  projectId,
  scope,
  openCamera,
}: {
  id: string;
  projectId: string;
  scope: string;
  openCamera: boolean;
}) {
  const { getToken } = useAuth();
  const router = useRouter(),
    insets = useSafeAreaInsets();
  const [audition, setAudition] = useState<Audition | null>(null),
    [project, setProject] = useState("");
  const [role, setRole] = useState<ProjectRole | null>(null),
    [drafts, setDrafts] = useState<AuditionDraft[]>([]);
  const [selection, setSelection] = useState<string[]>([]),
    [preview, setPreview] = useState<string | null>(null);
  const [playOnOpen, setPlayOnOpen] = useState(false);
  const [step, setStep] = useState<"brief" | "record" | "takes" | "reply">(
    openCamera ? "record" : "brief",
  );
  const [review, setReview] = useState(false),
    [pending, setPending] = useState<PendingAudition | null>(null);
  const [removeId, setRemoveId] = useState<string | null>(null),
    [remote, setRemote] = useState<{ id: string; url: string; startSeconds: number; request: number } | null>(null);
  const [busy, setBusy] = useState(""),
    [error, setError] = useState(""),
    [loaded, setLoaded] = useState(false);
  const [cameraRecording, setCameraRecording] = useState(false);
  usePreventRemove(cameraRecording, () =>
    setError("Stopp og lagre opptaket før du går tilbake."),
  );
  const [receipt, setReceipt] = useState("");
  const playbackRequest = useRef(0);
  const alive = useRef(true),
    sending = useRef(false),
    signal = useRef<AbortController | null>(null),
    generation = useRef(0);
  const outbox = "easeverse.audition.outbox." + scope;
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      signal.current?.abort();
    };
  }, []);

  const reload = useCallback(async () => {
    if (sending.current) return;
    const seq = ++generation.current;
    try {
      const token = await getToken();
      const [detail, item, local, saved] = await Promise.all([
        getProject(token, projectId),
        getAudition(token, projectId, id),
        listAuditionDrafts(scope),
        AsyncStorage.getItem(outbox),
      ]);
      if (!alive.current || seq !== generation.current) return;
      const cached: PendingAudition | null = saved ? JSON.parse(saved) : null;
      const open =
        (item.status === "open" || item.status === "revision_requested") &&
        (!item.deadlineAt || Date.parse(item.deadlineAt) > Date.now());
      const retry =
        open && cached?.round === submissionRound(item) ? cached : null;
      if (saved && !retry) await AsyncStorage.removeItem(outbox);
      if (!alive.current || seq !== generation.current) return;
      setAudition(item);
      setRole(detail.viewerRole);
      setProject(detail.project.name);
      setDrafts(local);
      setPending(retry);
      playbackRequest.current++;
      setRemote(null);
      if (retry) {
        setStep("takes");
        setReview(true);
        setSelection(retry.draftIds);
      } else {
        setReview(false);
        setSelection((previous) =>
          previous.filter((x) => local.some((t) => t.id === x)),
        );
        if (!open) setStep(item.submissions.length ? "reply" : "brief");
        else if (
          detail.viewerRole !== "vocalist" &&
          detail.viewerRole !== "band_member"
        )
          setStep("brief");
      }
      setError("");
    } catch (e) {
      if (alive.current && seq === generation.current) {
        setError((e as Error).message);
        setAudition(null);
      }
    } finally {
      if (alive.current && seq === generation.current) setLoaded(true);
    }
  }, [getToken, id, projectId, scope, outbox]);
  useFocusEffect(
    useCallback(() => {
      void reload();
      return () => {
        generation.current++;
      };
    }, [reload]),
  );
  const busyOrPending = Boolean(busy) || Boolean(pending);
  async function save(source: DraftSource) {
    setError("");
    if (
      audition?.requestedTakes === 1 &&
      !auditionFileInfo(source).contentType.startsWith("video/")
    ) {
      throw new Error(
        "Denne auditionen ber om én video. Velg en videofil eller åpne kameraet.",
      );
    }
    const draft = await saveAuditionDraft(scope, source);
    if (!alive.current) return;
    setDrafts((previous) => [...previous, draft]);
    setPlayOnOpen(false);
    setPreview(draft.id);
    setReview(false);
    setStep("takes");
  }
  async function remove(draft: AuditionDraft) {
    try {
      await removeAuditionDraft(scope, draft);
      if (!alive.current) return;
      setDrafts((old) => old.filter((t) => t.id !== draft.id));
      setSelection((old) => old.filter((t) => t !== draft.id));
      setRemoveId(null);
      if (preview === draft.id) setPreview(null);
    } catch (e) {
      if (alive.current) setError((e as Error).message);
    }
  }
  function toggle(id: string) {
    setReview(false);
    setSelection((old) =>
      old.includes(id) ? old.filter((x) => x !== id) : [...old, id],
    );
    setError("");
  }
  async function send() {
    if (
      !audition ||
      !review ||
      sending.current ||
      !validateAuditionSelection(selection, drafts, audition.requestedTakes)
    )
      return;
    const state: PendingAudition = pending ?? {
      round: submissionRound(audition),
      clientRequestId: randomUUID(),
      draftIds: [...selection],
      uploaded: {},
      submissionAttempted: false,
    };
    let lastCheckpoint = state;
    sending.current = true;
    generation.current++;
    const controller = new AbortController();
    signal.current = controller;
    const checkActive = () => {
      if (controller.signal.aborted || !alive.current)
        throw new Error("Innsendingen ble avbrutt.");
    };
    setBusy("Forbereder innsending …");
    setError("");
    try {
      const result = await deliverAudition(state, {
        persist: async (checkpoint) => {
          lastCheckpoint = checkpoint;
          checkActive();
          await AsyncStorage.setItem(outbox, JSON.stringify(checkpoint));
          checkActive();
          setPending(checkpoint);
        },
        upload: async (localId) => {
          checkActive();
          const draft = drafts.find((t) => t.id === localId);
          if (!draft) throw new Error("Opptaket finnes ikke på denne enheten.");
          setBusy("Laster opp " + auditionTakeLabel(draft) + " …");
          const token = await getToken();
          checkActive();
          const ticket = await createAuditionUpload(token, projectId, id, {
            filename: auditionDeliveryFilename(draft),
            contentType: draft.contentType,
            sizeBytes: draft.sizeBytes,
          });
          checkActive();
          if (new URL(ticket.uploadUrl).protocol !== "https:")
            throw new Error("Ugyldig adresse for privat opplasting.");
          await uploadAuditionDraft(
            scope,
            draft,
            ticket.uploadUrl,
            ticket.headers,
            controller.signal,
          );
          return ticket.takeId;
        },
        submit: async (requestId, takeIds) => {
          checkActive();
          setBusy("Sender til produsenten …");
          const token = await getToken();
          checkActive();
          return await submitAudition(token, projectId, id, requestId, takeIds);
        },
      });
      if (!alive.current) return;
      setAudition(result.audition);
      setReceipt(result.receipt.id);
      setStep("reply");
      setPending(null);
      setSelection([]);
      setReview(false);
      await AsyncStorage.removeItem(outbox);
    } catch (e) {
      if (
        alive.current &&
        e instanceof AuditionRequestError &&
        mayReplaceAuditionAttempt({
          ...lastCheckpoint,
          rejectedStatus: e.status,
        })
      ) {
        const rejected = { ...lastCheckpoint, rejectedStatus: e.status };
        setPending(rejected);
        await AsyncStorage.setItem(outbox, JSON.stringify(rejected)).catch(
          () => {},
        );
      }
      if (alive.current)
        setError(
          (e as Error).message ||
            "Kunne ikke sende. Opptakene er lagret på enheten.",
        );
    } finally {
      sending.current = false;
      if (alive.current) setBusy("");
    }
  }
  async function changeRejectedSelection() {
    if (!pending || !mayReplaceAuditionAttempt(pending) || sending.current)
      return;
    sending.current = true;
    setBusy("Kontrollerer leveringen …");
    try {
      // Another tab may already have delivered. Reconcile before releasing the outbox.
      const current = await getAudition(await getToken(), projectId, id);
      await AsyncStorage.removeItem(outbox);
      if (!alive.current) return;
      setAudition(current);
      setPending(null);
      setReview(false);
      setError("");
      setSelection([]);
      setStep(
        current.status === "submitted" || current.status === "approved" || current.status === "declined"
          ? "reply"
          : "takes",
      );
    } catch (error) {
      if (alive.current) setError((error as Error).message);
    } finally {
      sending.current = false;
      if (alive.current) setBusy("");
    }
  }
  async function play(take: AuditionTake, positionMs?: number) {
    const request = ++playbackRequest.current;
    setError("");
    if (remote?.id === take.id) {
      setRemote(positionMs === undefined ? null : { ...remote, startSeconds: positionMs / 1000, request });
      return;
    }
    try {
      const url = await getAuditionPlayback(
        await getToken(),
        projectId,
        id,
        take.id,
      );
      if (alive.current && request === playbackRequest.current) setRemote({ id: take.id, url, startSeconds: (positionMs ?? 0) / 1000, request });
    } catch (e) {
      if (alive.current && request === playbackRequest.current) setError((e as Error).message);
    }
  }

  const isArtist = role === "vocalist" || role === "band_member";
  const expired = Boolean(
    audition?.deadlineAt && Date.parse(audition.deadlineAt) <= Date.now(),
  );
  const accepting = Boolean(
    audition &&
    ["open", "revision_requested"].includes(audition.status) &&
    !expired &&
    isArtist,
  );
  const canReview =
    !!audition &&
    validateAuditionSelection(selection, drafts, audition.requestedTakes);
  const submissions = [...(audition?.submissions ?? [])].sort((a, b) =>
    b.submittedAt.localeCompare(a.submittedAt),
  );
  if (step === "record" && accepting && audition) {
    return (
      <Capture
        title={audition.title}
        projectName={project}
        instructions={audition.instructions}
        lyrics={audition.lyrics}
        autoOpen={openCamera}
        onRecordingChange={setCameraRecording}
        videoOnly={audition.requestedTakes === 1}
        disabled={busyOrPending}
        issue={error || undefined}
        onBack={() => {
          if (cameraRecording) return;
          setStep("brief");
          setError("");
        }}
        onLibrary={() => {
          if (cameraRecording) return;
          setStep("takes");
          setError("");
        }}
        onSave={save}
        onError={setError}
      />
    );
  }

  return (
    <View style={[styles.page, { paddingTop: insets.top }]}>
      <ScrollView
        contentContainerStyle={styles.wrap}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.actions}>
          <Action
            label="Tilbake"
            disabled={cameraRecording || !!busy}
            icon="chevron-back"
            onPress={() =>
              goBackWithFallback(router, {
                pathname: "/projects/[id]",
                params: { id: projectId },
              })
            }
          />
        </View>
        {!loaded && <ActivityIndicator accessibilityLabel="Henter audition" />}
        {!!error && (
          <View style={styles.card}>
            <Text accessibilityRole="alert" style={styles.error}>
              {error}
            </Text>
            <Action
              disabled={!!busy}
              label="Oppdater audition"
              onPress={() => void reload()}
            />
          </View>
        )}
        {audition && (
          <>
            <StudioHero
              title={audition.title}
              eyebrow="Audition"
              subtitle={project}
              projectId={projectId}
            />
            {isArtist && (
              <View style={styles.actions}>
                {(
                  [
                    { key: "brief", title: accepting ? "Øv" : "Forespørsel" },
                    { key: "record", title: "Ta opp" },
                    { key: "takes", title: accepting ? "Velg og send" : "Mine opptak" },
                  ] as const
                ).filter((item) => audition.status !== "declined" || item.key !== "record").map((item) => (
                  <Pressable
                    key={item.key}
                    accessibilityRole="tab"
                    accessibilityLabel={item.title}
                    aria-selected={step === item.key}
                    accessibilityState={{
                      selected: step === item.key,
                      disabled:
                        !!busy ||
                        !!pending ||
                        cameraRecording ||
                        (item.key === "record" && !accepting),
                    }}
                    disabled={
                      !!busy ||
                      !!pending ||
                      cameraRecording ||
                      (item.key === "record" && !accepting)
                    }
                    testID={"audition-tab-" + item.key}
                    onPress={() => {
                      setStep(item.key);
                      setReview(false);
                    }}
                    style={[
                      styles.action,
                      step === item.key && styles.selected,
                      (!!busy || !!pending || cameraRecording || (item.key === "record" && !accepting)) && { opacity: 0.5 },
                    ]}
                  >
                    <Text style={styles.text}>{item.title}</Text>
                  </Pressable>
                ))}
                {!!submissions.length && (
                  <Action
                    label="Kvittering og svar"
                    icon="mail-outline"
                    disabled={!!busy || cameraRecording}
                    onPress={() => setStep("reply")}
                  />
                )}
              </View>
            )}
            {step === "brief" && (
              <View style={styles.card} testID="audition-brief">
                <Text style={styles.title} accessibilityRole="header">
                  Fra produsenten
                </Text>
                {!!audition.instructions && (
                  <Text selectable style={styles.text}>
                    {audition.instructions}
                  </Text>
                )}
                {!!audition.lyrics && (
                  <>
                    <Text style={styles.subtitle}>Sangtekst</Text>
                    <Text selectable style={styles.text}>
                      {audition.lyrics}
                    </Text>
                  </>
                )}
                <Text style={styles.muted}>
                  {statusText[audition.status]} · {audition.requestedTakes}{" "}
                  opptak
                  {audition.deadlineAt
                    ? " · Frist " + dateText(audition.deadlineAt)
                    : ""}
                </Text>
                {expired && (
                  <Text style={styles.muted}>
                    Fristen for innsending er utløpt.
                  </Text>
                )}
                {audition.status === "revision_requested" &&
                  submissions[0]?.revisionNote && (
                    <Text style={styles.text}>
                      Tilbakemelding fra produsenten{"\n"}
                      {submissions[0].revisionNote}
                    </Text>
                  )}
                {accepting && (
                  <Action
                    primary
                    label="Gå til opptak"
                    icon="videocam-outline"
                    onPress={() => setStep("record")}
                  />
                )}
              </View>
            )}
            {step === "takes" && isArtist && !review && (
              <View style={styles.card}>
                <Text accessibilityRole="header" style={styles.title}>
                  Mine private opptak
                </Text>
                <Text style={styles.muted}>
                  {accepting
                    ? "Velg " +
                      audition.requestedTakes +
                      " opptak til produsenten i " +
                      project +
                      ". Minst ett opptak må være en video."
                    : "Opptakene er lagret på denne enheten."}
                </Text>
                {!drafts.length && (
                  <Text style={styles.muted}>
                    Opptak du spiller inn eller importerer, vises her.
                  </Text>
                )}
                {accepting && (
                  <Action
                    label={
                      drafts.length
                        ? "Ta opp eller importer en ny take"
                        : "Gå til opptak"
                    }
                    icon="add-circle-outline"
                    onPress={() => setStep("record")}
                  />
                )}
                {drafts.map((draft) => (
                  <View
                    key={draft.id}
                    style={[
                      styles.track,
                      selection.includes(draft.id) && styles.selected,
                    ]}
                  >
                    <DraftSummary scope={scope} draft={draft} />
                    <View style={styles.actions}>
                      {accepting && (
                        <Pressable
                          accessibilityRole="checkbox"
                          accessibilityLabel={"Velg " + auditionTakeLabel(draft).toLowerCase()}
                          aria-checked={selection.includes(draft.id)}
                          accessibilityState={{
                            checked: selection.includes(draft.id),
                            disabled: busyOrPending,
                          }}
                          disabled={busyOrPending}
                          onPress={() => toggle(draft.id)}
                          style={styles.action}
                        >
                          <Ionicons
                            name={
                              selection.includes(draft.id)
                                ? "checkbox"
                                : "square-outline"
                            }
                            color="#FF9C62"
                            size={20}
                          />
                          <Text style={styles.text}>
                            {selection.includes(draft.id) ? "Valgt" : "Velg"}
                          </Text>
                        </Pressable>
                      )}
                      <Action
                        disabled={!!busy}
                        label={
                          preview === draft.id
                            ? "Lukk avspilling"
                            : "Spill av " + auditionTakeLabel(draft).toLowerCase()
                        }
                        icon="play-outline"
                        onPress={() => {
                          setPlayOnOpen(true);
                          setPreview(preview === draft.id ? null : draft.id);
                        }}
                      />
                      <Action
                        disabled={busyOrPending}
                        label={"Slett " + auditionTakeLabel(draft).toLowerCase()}
                        icon="trash-outline"
                        onPress={() => setRemoveId(draft.id)}
                      />
                    </View>
                    {removeId === draft.id && (
                      <View style={styles.actions}>
                        <Text style={styles.muted}>
                          Slette denne lokale kopien?
                        </Text>
                        <Action
                          label="Ja, slett"
                          onPress={() => void remove(draft)}
                        />
                        <Action
                          label="Behold opptak"
                          onPress={() => setRemoveId(null)}
                        />
                      </View>
                    )}
                    {preview === draft.id && (
                      <DraftPreview
                        key={draft.id}
                        scope={scope}
                        draft={draft}
                        disabled={busyOrPending || !accepting}
                        autoPlay={playOnOpen}
                        onSave={save}
                        onError={setError}
                      />
                    )}
                  </View>
                ))}
                {accepting && (
                  <>
                    <Text style={styles.muted}>
                      {selection.length} av {audition.requestedTakes} opptak
                      valgt
                    </Text>
                    <Action
                      primary
                      testID="audition-review"
                      disabled={!canReview || busyOrPending}
                      label="Se gjennom innsending"
                      onPress={() => {
                        setError("");
                        setReview(true);
                      }}
                    />
                  </>
                )}
              </View>
            )}
            {step === "takes" && review && accepting && (
              <View style={styles.card}>
                <Text accessibilityRole="header" style={styles.title}>
                  Kontroller innsendingen
                </Text>
                <Text style={styles.text}>
                  Mottaker: produsenten i {project}
                </Text>
                {selection.map((draftId) => {
                  const draft = drafts.find((t) => t.id === draftId);
                  return draft ? (
                    <View key={draftId} style={styles.track}>
                      <DraftSummary scope={scope} draft={draft} />
                      <DraftPreview
                        scope={scope}
                        draft={draft}
                        disabled
                        onSave={save}
                        onError={setError}
                      />
                    </View>
                  ) : null;
                })}
                <Text style={styles.muted}>
                  Når du sender, får produsenten tilgang til disse opptakene.
                </Text>
                {!!busy && (
                  <Text accessibilityLiveRegion="polite" style={styles.muted}>
                    {busy}
                  </Text>
                )}
                <View style={styles.actions}>
                  <Action
                    primary
                    testID={pending ? "audition-retry" : "audition-send"}
                    disabled={!!busy || !canReview}
                    label={
                      pending
                        ? "Prøv innsendingen igjen"
                        : "Send til produsenten"
                    }
                    icon="paper-plane-outline"
                    onPress={() => void send()}
                  />
                  {pending && mayReplaceAuditionAttempt(pending) && !busy && (
                    <Action
                      label="Endre valgte opptak"
                      onPress={() => void changeRejectedSelection()}
                    />
                  )}
                  {!pending && (
                    <Action
                      label="Endre valg"
                      disabled={!!busy}
                      onPress={() => setReview(false)}
                    />
                  )}
                </View>
              </View>
            )}
            {step === "reply" && submissions.length > 0 && (
              <View style={styles.card} testID="audition-receipt">
                <Text accessibilityRole="header" style={styles.title}>
                  Kvittering og svar
                </Text>
                {!!receipt && (
                  <Text
                    accessibilityLiveRegion="polite"
                    style={styles.subtitle}
                  >
                    Opptakene er sendt til produsenten.
                  </Text>
                )}
                {submissions.map((sub) => (
                  <View style={styles.track} key={sub.id}>
                    <Text style={styles.subtitle}>
                      Sendt {dateText(sub.submittedAt)}
                    </Text>
                    {sub.reviewStatus === "declined" ? (
                      <View style={styles.card} testID="audition-decline-message">
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                          <Image source={require("../../assets/images/studio/icon.png")} style={{ width: 32, height: 32, borderRadius: 8 }} />
                          <Text accessibilityRole="header" style={styles.subtitle}>Beskjed fra produsenten</Text>
                        </View>
                        <Text style={styles.muted}>Avslått · {audition.title}</Text>
                        {!!sub.declineMessage && <Text selectable style={styles.text}>{sub.declineMessage}</Text>}
                      </View>
                    ) : <Text style={styles.text}>
                      {sub.reviewStatus === "approved"
                        ? "Godkjent av produsenten"
                        : sub.reviewStatus === "revision_requested"
                          ? "Produsenten ber om et nytt opptak"
                          : "Venter på tilbakemelding"}
                    </Text>}
                    {!!sub.revisionNote && (
                      <Text style={styles.text}>{sub.revisionNote}</Text>
                    )}
                    <Text selectable style={styles.muted}>Kvittering {sub.id}</Text>
                    {sub.takes.map((t) => (
                      <View key={t.id} style={{ gap: 6 }}>
                        <Action
                          icon="play-outline"
                          label={
                            remote?.id === t.id
                              ? "Lukk innsendt opptak"
                              : "Spill av " + t.filename
                          }
                          onPress={() => void play(t)}
                        />
                        {remote?.id === t.id && (
                          <MediaPreview
                            key={remote.request}
                            url={remote.url}
                            startSeconds={remote.startSeconds}
                            autoPlay
                            contentType={t.contentType}
                          />
                        )}
                        {t.comments?.map((comment) => {
                          const seconds = Math.floor(comment.positionMs / 1000);
                          const time = Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
                          return <Pressable key={comment.id} accessibilityRole="button" accessibilityLabel={`Spill fra ${time}. ${comment.body}`} onPress={() => void play(t, comment.positionMs)} style={[styles.action, { alignItems: "flex-start", justifyContent: "flex-start" }]}>
                            <Text style={styles.actionText}>{time}</Text><Text style={[styles.text, { flex: 1 }]}>{comment.body}</Text>
                          </Pressable>;
                        })}
                      </View>
                    ))}
                  </View>
                ))}
                {accepting && (
                  <Action
                    primary
                    label="Forbered ny levering"
                    onPress={() => setStep("brief")}
                  />
                )}
              </View>
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
}
