import React, { useCallback, useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { router } from "expo-router";
import { Text } from "react-native";
import Colors from "@/constants/colors";
import { OnboardingChecklist, type ChecklistStep } from "./OnboardingChecklist";
import { AUTH_CONFIGURED } from "@/lib/use-app-user";
import { listProjects, type ProjectListItem } from "@/lib/projects-client";
import { fetchTakes } from "@/lib/takes-client";

const DISMISS_KEY = "@easeverse_studio_onboarding_dismissed_v1";

type Snapshot = {
  loaded: boolean;
  role: "producer" | "vocalist" | "band" | "observer" | "unknown";
  hasProject: boolean;
  singleProducerProjectId?: string;
  hasInvitedMember: boolean;
  hasTake: boolean;
};

type MicrophoneSetup = {
  micGranted: boolean;
  requestMicrophone: () => Promise<boolean>;
};

export function StudioOnboardingChecklist(props: MicrophoneSetup) {
  if (!AUTH_CONFIGURED) return null;
  return <Inner {...props} />;
}

function Inner({ micGranted, requestMicrophone }: MicrophoneSetup) {
  const [micDenied, setMicDenied] = useState(false);
  const { useAuth } = require("@/lib/creatorhub-auth") as typeof import("@/lib/creatorhub-auth");
  const { getToken, isLoaded, isSignedIn } = useAuth();
  const [snap, setSnap] = useState<Snapshot>({
    loaded: false,
    role: "unknown",
    hasProject: false,
    hasInvitedMember: false,
    hasTake: false,
  });
  const [dismissed, setDismissed] = useState<boolean>(false);

  useEffect(() => {
    void AsyncStorage.getItem(DISMISS_KEY).then((v) => setDismissed(v === "1"));
  }, []);

  const load = useCallback(async () => {
    if (!isSignedIn) {
      setSnap((s) => ({ ...s, loaded: true }));
      return;
    }
    try {
      const token = await getToken();
      const [projects, takes] = await Promise.all([
        listProjects(token).catch(() => [] as ProjectListItem[]),
        fetchTakes(token).catch(() => []),
      ]);
      const producerProjects = projects.filter((project) => project.role === "producer");
      const role: Snapshot["role"] = producerProjects.length > 0
        ? "producer"
        : projects.some((p) => p.role === "vocalist")
          ? "vocalist"
          : projects.some((p) => p.role === "band_member" || p.role === "mix_engineer")
            ? "band"
            : projects.some((p) => p.role === "observer")
              ? "observer"
              : "unknown";
      const hasInvited = projects.some((p) => p.memberCount > 1);
      setSnap({
        loaded: true,
        role,
        singleProducerProjectId: producerProjects.length === 1 ? producerProjects[0].id : undefined,
        hasProject: projects.length > 0,
        hasInvitedMember: hasInvited,
        hasTake: takes.length > 0,
      });
    } catch {
      setSnap((s) => ({ ...s, loaded: true }));
    }
  }, [getToken, isSignedIn]);

  useEffect(() => {
    if (!isLoaded) return;
    void load();
  }, [isLoaded, load]);

  if (!snap.loaded || !isSignedIn || dismissed) return null;

  // Pick producer flow by default — most people who sign up first are producers.
  const isVocalistFlow = snap.role === "vocalist" || snap.role === "band" || snap.role === "observer";

  const steps: ChecklistStep[] = isVocalistFlow
    ? buildVocalistSteps(snap, micGranted, () => {
        void requestMicrophone().then((granted) => setMicDenied(!granted));
      })
    : buildProducerSteps(snap);

  const allDone = steps.every((s) => s.done);
  if (allDone) {
    void AsyncStorage.setItem(DISMISS_KEY, "1");
    return null;
  }

  const onDismiss = async () => {
    setDismissed(true);
    await AsyncStorage.setItem(DISMISS_KEY, "1");
  };

  return (
    <>
      <OnboardingChecklist
        steps={steps}
        onDismiss={onDismiss}
        title={isVocalistFlow ? "Welcome to the vocal session" : "Set up your studio session"}
        subtitleFormatter={(d, t) => `${d}/${t} steps completed${isVocalistFlow ? " · you'll be invited by the producer" : ""}`}
      />
      {isVocalistFlow && micDenied && !micGranted && (
        <Text accessibilityRole="alert" style={{ color: Colors.textSecondary }}>
          Mikrofontilgang ble ikke gitt. Gi EaseVerse tilgang i innstillingene og prøv igjen.
        </Text>
      )}
    </>
  );
}

function buildProducerSteps(snap: Snapshot): ChecklistStep[] {
  return [
    {
      id: "pro-tools-review-console",
      label: "Åpne CreatorHub Review Console (AAX) i Pro Tools",
      done: false, // we can't detect this reliably; producer marks done by clicking
      onPress: () => router.push("/pro-tools"),
    },
    {
      id: "create-project",
      label: snap.hasProject ? "Create a project" : "Create your first project",
      done: snap.hasProject,
      onPress: () => router.push("/projects"),
    },
    {
      id: "invite-band",
      label: "Invite vocalist + band members",
      done: snap.hasInvitedMember,
      onPress: () => router.push("/projects"),
    },
    {
      id: "first-take",
      label: "Åpne prosjekt for din første take",
      done: snap.hasTake,
      onPress: () => snap.singleProducerProjectId
        ? router.push({ pathname: "/projects/[id]", params: { id: snap.singleProducerProjectId } })
        : router.push("/projects"),
    },
  ];
}

function buildVocalistSteps(snap: Snapshot, micGranted: boolean, requestMicrophone: () => void): ChecklistStep[] {
  return [
    {
      id: "open-booth",
      label: "Ask the producer for your Booth URL (or open from invite)",
      done: false,
    },
    {
      id: "mic-permission",
      label: "Allow microphone access",
      done: micGranted,
      onPress: requestMicrophone,
    },
    {
      id: "first-take",
      label: snap.hasTake ? "Record your first take" : "Wait for the producer to start",
      done: snap.hasTake,
    },
  ];
}
