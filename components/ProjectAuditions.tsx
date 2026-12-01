import React, { useCallback, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { router, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import Colors from "@/constants/colors";
import { useAuth } from "@/lib/creatorhub-auth";
import { listAuditions, type Audition } from "@/lib/audition-client";

const labels: Record<Audition["status"], string> = {
  open: "Invitert",
  submitted: "Levert",
  revision_requested: "Nytt opptak ønsket",
  approved: "Godkjent",
  declined: "Avslått · Se beskjed",
};

export function AuditionRows({
  projectId,
  items,
}: {
  projectId: string;
  items: Audition[];
}) {
  const openRequest = (id: string, capture = false) =>
    router.push({
      pathname: "/audition/[id]",
      params: { id, projectId, ...(capture ? { capture: "1" } : {}) },
    });
  return (
    <>
      {items.map((audition) => {
        const canRecord =
          (audition.status === "open" ||
            audition.status === "revision_requested") &&
          !!audition.deadlineAt &&
          Date.parse(audition.deadlineAt) > Date.now();
        const due = audition.deadlineAt
          ? new Date(audition.deadlineAt).toLocaleDateString("nb-NO", {
              day: "numeric",
              month: "short",
            })
          : "";
        return (
          <View style={s.entry} key={audition.id}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                audition.title + ", " + labels[audition.status]
              }
              onPress={() => openRequest(audition.id)}
              style={s.row}
            >
              <View style={s.text}>
                <Text style={s.name}>{audition.title}</Text>
                <Text style={s.meta}>
                  {labels[audition.status]}
                  {due ? " · Frist " + due : ""}
                </Text>
              </View>
              <Ionicons
                name="chevron-forward"
                size={18}
                color={Colors.textTertiary}
              />
            </Pressable>
            {canRecord && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={"Ta opp til " + audition.title}
                onPress={() => openRequest(audition.id, true)}
                style={s.capture}
              >
                <Ionicons
                  name="videocam-outline"
                  size={18}
                  color={Colors.gradientMid}
                />
                <Text style={s.captureLabel}>Ta opp video</Text>
              </Pressable>
            )}
          </View>
        );
      })}
    </>
  );
}

export function ProjectAuditions({ projectId }: { projectId: string }) {
  const { user, getToken } = useAuth();
  const scope = JSON.stringify([projectId, user?.id]);
  const [result, setResult] = useState<{
    scope: string;
    auditions?: Audition[];
    error?: string;
  }>();
  const generation = useRef(0);
  const reload = useCallback(async () => {
    if (!user?.id) return;
    const request = ++generation.current;
    setResult(undefined);
    try {
      const auditions = await listAuditions(await getToken(), projectId);
      if (request === generation.current) setResult({ scope, auditions });
    } catch (error) {
      if (request === generation.current) setResult({ scope, error: (error as Error).message });
    }
  }, [scope, user?.id, getToken, projectId]);
  useFocusEffect(useCallback(() => {
    void reload();
    return () => { generation.current++; };
  }, [reload]));
  const items = result?.scope === scope ? result : undefined;
  return (
    <View style={s.panel} testID="project-auditions">
      <View style={s.head}>
        <Ionicons
          name="videocam-outline"
          size={21}
          color={Colors.gradientMid}
        />
        <Text accessibilityRole="header" style={s.title}>
          EaseVerse Audition
        </Text>
      </View>
      {!items ? (
        <ActivityIndicator color={Colors.gradientMid} />
      ) : items.error ? (
        <View>
          <Text accessibilityRole="alert" style={s.meta}>
            {items.error}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={reload}
            style={s.row}
          >
            <Text style={s.name}>Prøv igjen</Text>
          </Pressable>
        </View>
      ) : items.auditions?.length ? (
        <AuditionRows projectId={projectId} items={items.auditions} />
      ) : (
        <Text style={s.meta}>
          Ingen auditioninvitasjoner i dette prosjektet ennå.
        </Text>
      )}
    </View>
  );
}
const s = StyleSheet.create({
  panel: {
    gap: 10,
    padding: 16,
    marginVertical: 8,
    backgroundColor: Colors.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.borderGlass,
  },
  head: { flexDirection: "row", alignItems: "center", gap: 9 },
  title: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 16,
    color: Colors.textPrimary,
  },
  entry: {
    borderTopWidth: 1,
    borderColor: Colors.borderGlass,
    paddingVertical: 2,
  },
  capture: {
    minHeight: 44,
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    paddingHorizontal: 8,
  },
  captureLabel: {
    fontFamily: "Inter_600SemiBold",
    color: Colors.gradientMid,
    fontSize: 14,
  },
  row: {
    flexDirection: "row",
    minHeight: 48,
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    paddingVertical: 9,
  },
  text: { flex: 1, gap: 4 },
  name: {
    fontFamily: "Inter_600SemiBold",
    color: Colors.textPrimary,
    fontSize: 14,
  },
  meta: {
    fontFamily: "Inter_400Regular",
    color: Colors.textSecondary,
    fontSize: 13,
    lineHeight: 19,
  },
});
