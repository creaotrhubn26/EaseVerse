import SpotifyArtistField from "@/components/SpotifyArtistField";
import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import Colors from "@/constants/colors";
import { useAuth } from "@/lib/creatorhub-auth";
import { useApp } from "@/lib/AppContext";
import { authedFetch } from "@/lib/authed-fetch";

type Profile = {
  name: string;
  role: string;
  instrument: string;
  email: string;
  phone: string;
  bio: string;
  avatarUrl: string;
  links: Record<string, string>;
  contributions: string[];
  completed: boolean;
};
type Invite = {
  projectTitle: string;
  profile: Profile;
  easeverseAccess: boolean;
  linked?: { projectId: string; trackId: string | null } | null;
  completed?: boolean;
};
// The shared Sound Room invitation uses the CreatorHub Workspace identity on web and native.
const workspace = {
  background: "#0a0f1a",
  panel: "#0f1729",
  border: "rgba(255,255,255,0.12)",
  accent: "#ff8c00",
  onAccent: "#150d05",
};
const creatorHubWordmark = require("@/assets/images/creatorhub-wordmark-light.png");
const validToken = (token: string) => /^inv_[A-Za-z0-9_-]{16,76}$/.test(token);
export default function SoundRoomInvitation() {
  const params = useLocalSearchParams<{ token: string }>();
  const token = Array.isArray(params.token)
    ? params.token[0]
    : params.token || "";
  const auth = useAuth();
  const { isLoaded, isSignedIn, getToken } = auth;
  const { settings } = useApp();
  const insets = useSafeAreaInsets();
  const [en, setEn] = useState(
    !/norsk|norwegian|^no$|^nb$/i.test(settings.language)
  );
  const t = (no: string, english: string) => (en ? english : no);
  const [verifiedIdentity, setVerifiedIdentity] = useState<string | null>(null);
  const [showDetails, setShowDetails] = useState(false);
  const [invite, setInvite] = useState<Invite | null>(null),
    [profile, setProfile] = useState<Profile | null>(null),
    [loading, setLoading] = useState(false),
    [saving, setSaving] = useState(false),
    [error, setError] = useState(""),
    [done, setDone] = useState(false),
    [attempt, setAttempt] = useState(0);
  const savingRef = useRef(false);
  const identity = `${token}:${auth.user?.id || ""}`;
  const active = useRef(identity);
  active.current = identity;
  const path = `/sound-room/invite/${token}`;
  useEffect(() => {
    setVerifiedIdentity(null);
    setShowDetails(false);
    setInvite(null);
    setProfile(null);
    setDone(false);
    setError("");
    setLoading(false);
    if (!isLoaded || !isSignedIn || !validToken(token)) return;
    const controller = new AbortController();
    setLoading(true);
    void (async () => {
      try {
        const response = await authedFetch(
          "/api/sound-room/invitation",
          await getToken(),
          {
            method: "POST",
            signal: controller.signal,
            body: JSON.stringify({ action: "lookup", inviteToken: token }),
          }
        );
        if (!response.ok)
          throw new Error(response.status === 404 ? "unavailable" : "load");
        const data = (await response.json()) as Invite;
        if (controller.signal.aborted) return;
        setVerifiedIdentity(identity);
        setInvite(data);
        setProfile(data.profile);
      } catch (e) {
        if (!controller.signal.aborted)
          setError(
            e instanceof Error && e.message === "unavailable"
              ? "unavailable"
              : "load"
          );
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [identity, isLoaded, isSignedIn, getToken, attempt, token]);
  const verified = auth.isSignedIn && verifiedIdentity === identity && error !== "unavailable";
  const login = async () => {
    setError("");
    try {
      const ok = await auth.signIn(path);
      if (ok && Platform.OS !== "web") router.replace(path as never);
    } catch {
      setError("login");
    }
  };
  const set = (key: keyof Profile, value: unknown) =>
    setProfile((p) => (p ? { ...p, [key]: value } : p));
  const photo = async () => {
    try {
      const selected = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.6,
        base64: true,
      });
      if (selected.canceled) return;
      const asset = selected.assets[0];
      if (!asset.base64 || asset.base64.length > 2_800_000) {
        setError("photo");
        return;
      }
      set(
        "avatarUrl",
        `data:${
          ["image/png", "image/jpeg", "image/webp"].includes(
            asset.mimeType || ""
          )
            ? asset.mimeType
            : "image/jpeg"
        };base64,${asset.base64}`
      );
      setError("");
    } catch {
      setError("photo");
    }
  };
  const save = async () => {
    if (!profile?.name.trim() || savingRef.current) return;
    const who = identity;
    savingRef.current = true;
    setSaving(true);
    setError("");
    try {
      const response = await authedFetch(
        "/api/sound-room/invitation",
        await getToken(),
        {
          method: "POST",
          body: JSON.stringify({
            action: "complete",
            inviteToken: token,
            profile,
          }),
        }
      );
      if (!response.ok)
        throw new Error(response.status === 404 ? "unavailable" : response.status === 400 ? "spotify" : "save");
      const data = (await response.json()) as Invite;
      if (active.current !== who) return;
      setInvite(data);
      setDone(true);
    } catch (e) {
      if (active.current === who) {
        if (e instanceof Error && e.message === "spotify") setShowDetails(true);
        setError(
          e instanceof Error && ["unavailable", "spotify"].includes(e.message)
            ? e.message
            : "save"
        );
      }
    } finally {
      savingRef.current = false;
      if (active.current === who) setSaving(false);
    }
  };
  const errorText =
    error === "unavailable"
      ? t(
          "Invitasjonen er utløpt, trukket tilbake eller sendt til en annen e-postadresse. Logg inn med den inviterte adressen, eller be produsenten om en ny invitasjon.",
          "This invitation has expired, was withdrawn, or belongs to another email address. Sign in with the invited address or ask the producer for a new invitation."
        )
      : error === "photo"
      ? t(
          "Bildet kunne ikke brukes. Velg et mindre JPG- eller PNG-bilde.",
          "Could not use this image. Choose a smaller JPG or PNG image."
        )
      : error === "spotify"
      ? t("Kontroller profilfeltene og velg en gyldig Spotify-artist. Du kan også tømme Spotify-feltet.", "Check your profile fields and select a valid Spotify artist. You can also clear the Spotify field.")
      : error === "save"
      ? t(
          "Profilen kunne ikke lagres. Opplysningene er fortsatt her. Prøv igjen.",
          "Could not save your profile. Your changes are still here. Try again."
        )
      : error === "openApp"
      ? t("EaseVerse-appen kunne ikke åpnes. Du kan fortsette her i nettleseren.", "Could not open the EaseVerse app. You can continue in this browser.")
      : error === "login"
      ? t(
          "Innloggingen ble ikke fullført. Prøv igjen.",
          "Sign-in did not complete. Try again."
        )
      : t(
          "Invitasjonen kunne ikke lastes akkurat nå. Prøv igjen.",
          "Could not load the invitation right now. Try again."
        );
  const button = (
    label: string,
    onPress: () => void,
    secondary = false,
    disabled = false
  ) => (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      style={[
        styles.button,
        secondary && styles.secondary,
        disabled && styles.disabled,
      ]}
    >
      <Text style={[styles.buttonText, secondary && styles.secondaryText]}>
        {label}
      </Text>
    </Pressable>
  );
  const field = (
    label: string,
    key: keyof Profile,
    options: {
      multiline?: boolean;
      keyboardType?: "default" | "phone-pad" | "url";
    } = {}
  ) => (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        value={String(profile?.[key] || "")}
        onChangeText={(value) => set(key, value)}
        editable={!saving}
        multiline={options.multiline}
        keyboardType={options.keyboardType || "default"}
        maxLength={key === "bio" ? 2000 : key === "name" ? 200 : 120}
        style={[styles.input, options.multiline && styles.multiline]}
        placeholderTextColor={Colors.textTertiary}
      />
    </View>
  );
  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.scroll,
          { paddingTop: insets.top + 20, paddingBottom: insets.bottom + 28 },
        ]}
      >
        <View style={styles.card}>
          <View style={styles.top}>
            <Image accessible accessibilityLabel="CreatorHub Norge" source={creatorHubWordmark} resizeMode="contain" style={styles.wordmark} />
            <View style={styles.languages}>
              {(["NO", "EN"] as const).map((code) => {
                const selected = en === (code === "EN");
                return (
                  <Pressable
                    key={code}
                    accessibilityRole="button"
                    accessibilityLabel={code === "NO" ? "Norsk" : "English"}
                    accessibilityState={{ selected }}
                    onPress={() => setEn(code === "EN")}
                    style={styles.languageButton}
                  >
                    <Text style={[styles.language, selected && styles.selectedLanguage]}>{code}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
          <View style={styles.panel}>
            <Text style={styles.eyebrow}>{verified && invite?.projectTitle ? "EaseVerse · Sound Room" : "EaseVerse"}</Text>
            <Text accessibilityRole="header" style={styles.title}>
              {!validToken(token) || error === "unavailable"
                ? t("Invitasjonen er utilgjengelig", "Invitation unavailable")
                : verified && done
                ? t("Profilen din er lagret", "Your profile is saved")
                : verified && invite?.projectTitle
                ? invite.projectTitle
                : t("Invitasjon til Sound Room", "Sound Room invitation")}
            </Text>
            {!validToken(token) ? (
              <Text accessibilityRole="alert" style={styles.error}>
                {t(
                  "Lenken er ufullstendig. Åpne den fra e-posten på nytt, eller be produsenten om en ny invitasjon.",
                  "The link is incomplete. Reopen it from your email or ask the producer for a new invitation."
                )}
              </Text>
            ) : (
              <>
                {!auth.isLoaded || loading ? (
                  <ActivityIndicator
                    accessibilityLabel={t(
                      "Laster invitasjonen",
                      "Loading invitation"
                    )}
                    color={workspace.accent}
                  />
                ) : null}
                {auth.isLoaded && !auth.isSignedIn ? (
                  <>
                    <Text style={styles.body}>
                      {t(
                        "Logg inn i EaseVerse med samme e-postadresse som du fikk invitasjonen på. Da kan du se låten og fylle ut artistprofilen din.",
                        "Sign in to EaseVerse with the email address that received the invitation to see the song and complete your artist profile."
                      )}
                    </Text>
                    {button(
                      auth.isSigningIn
                        ? t("Åpner innlogging…", "Opening sign-in…")
                        : t(
                            "Fortsett med CreatorHub",
                            "Continue with CreatorHub"
                          ),
                      () => void login(),
                      false,
                      auth.isSigningIn
                    )}
                  </>
                ) : null}
                {error ? (
                  <View accessibilityRole="alert" style={styles.notice}>
                    <Text style={styles.error}>{errorText}</Text>
                    {error === "load"
                      ? button(
                          t("Prøv igjen", "Try again"),
                          () => setAttempt((a) => a + 1),
                          true
                        )
                      : null}
                  </View>
                ) : null}
                {auth.isSignedIn && !verified ? (
                  <>
                    <Text style={styles.account}>
                      {t("Innlogget som", "Signed in as")} {auth.user?.email}
                    </Text>
                    {error === "unavailable"
                      ? button(
                          t("Bytt konto", "Switch account"),
                          () => {
                            void auth.signOut();
                          },
                          true
                        )
                      : null}
                  </>
                ) : null}
                {verified && profile && !done ? (
                  <>
                    <View style={styles.identity}>
                      <Text style={styles.role}>{profile.role || t("Bidragsyter", "Contributor")}</Text>
                      <Text style={styles.account}>{t("Invitert e-post", "Invited email")}: {profile.email}</Text>
                    </View>
                    <Text style={styles.body}>
                      {t("Bekreft navnet ditt slik du vil at det skal vises for produsenten i Sound Room.", "Confirm the name you want your producer to see in Sound Room.")}
                    </Text>
                    {field(t("Navn", "Name"), "name")}
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ expanded: showDetails }}
                      onPress={() => setShowDetails(!showDetails)}
                      style={styles.detailsToggle}
                    >
                      <Text style={styles.link}>{t("Flere profilopplysninger (valgfritt)", "More profile details (optional)")}</Text>
                      <Ionicons name={showDetails ? "chevron-up" : "chevron-down"} size={18} color={workspace.accent} />
                    </Pressable>
                    {showDetails ? (
                      <View style={styles.details}>
                        <Pressable
                          onPress={() => void photo()}
                          disabled={saving}
                          accessibilityRole="button"
                          accessibilityLabel={t(
                            "Velg profilbilde",
                            "Choose profile photo"
                          )}
                          style={styles.photo}
                        >
                          {profile.avatarUrl ? (
                            <Image
                              source={{ uri: profile.avatarUrl }}
                              style={styles.avatar}
                            />
                          ) : (
                            <Ionicons
                              name="person-circle-outline"
                              size={80}
                              color={workspace.accent}
                            />
                          )}
                          <Text style={styles.link}>
                            {t("Velg profilbilde", "Choose profile photo")}
                          </Text>
                        </Pressable>
                        {field(
                          t("Instrument (valgfritt)", "Instrument (optional)"),
                          "instrument"
                        )}
                        <View style={styles.field}>
                          <Text style={styles.label}>
                            {t(
                              "Bidrag – skill med komma",
                              "Contributions – separate with commas"
                            )}
                          </Text>
                          <TextInput
                            accessibilityLabel={t("Bidrag", "Contributions")}
                            value={profile.contributions.join(", ")}
                            editable={!saving}
                            onChangeText={(value) =>
                              set(
                                "contributions",
                                value.split(",").map((v) => v.trimStart())
                              )
                            }
                            style={styles.input}
                          />
                        </View>
                        {field(
                          t("Telefon (valgfritt)", "Phone (optional)"),
                          "phone",
                          { keyboardType: "phone-pad" }
                        )}
                        {field(
                          t("Kort om deg (valgfritt)", "About you (optional)"),
                          "bio",
                          { multiline: true }
                        )}
                        <Text style={styles.section}>
                          {t(
                            "Sosiale kontoer (valgfritt)",
                            "Social accounts (optional)"
                          )}
                        </Text>
                        <SpotifyArtistField value={profile.links.spotify || ""} onChange={(value) => set("links", { ...profile.links, spotify: value })} inviteToken={token} getToken={getToken} en={en} disabled={saving} />
                        {["instagram", "tiktok", "youtube"].map((key) => (
                          <View style={styles.field} key={key}>
                            <Text style={styles.label}>
                              {key === "tiktok"
                                ? "TikTok"
                                : key.charAt(0).toUpperCase() + key.slice(1)}
                            </Text>
                            <TextInput
                              accessibilityLabel={key}
                              autoCapitalize="none"
                              autoCorrect={false}
                              maxLength={600}
                              editable={!saving}
                              value={profile.links[key] || ""}
                              onChangeText={(value) =>
                                set("links", { ...profile.links, [key]: value })
                              }
                              style={styles.input}
                            />
                          </View>
                        ))}
                      </View>
                    ) : null}
                    {button(
                      saving
                        ? t("Lagrer…", "Saving…")
                        : t(
                            "Lagre profil og fortsett",
                            "Save profile and continue"
                          ),
                      () => void save(),
                      false,
                      saving || !profile.name.trim()
                    )}
                    <Text style={styles.footnote}>
                      {t(
                        "Opplysningene brukes til å administrere samarbeidet i dette prosjektet. Ingen avtaler signeres eller betalinger gjennomføres her.",
                        "These details are used to manage this project collaboration. No agreements are signed and no payments are made here."
                      )}
                    </Text>
                  </>
                ) : null}
                {verified && done ? (
                  <>
                    <Ionicons
                      name="checkmark-circle"
                      size={48}
                      color={Colors.successUnderline}
                    />
                    <Text accessibilityLiveRegion="polite" style={styles.body}>
                      {t(
                        "Produsenten kan nå se opplysningene dine i Sound Room.",
                        "Your producer can now see your details in Sound Room."
                      )}
                    </Text>
                    {invite?.projectTitle ? <Text style={styles.project}>{invite.projectTitle}</Text> : null}
                    {invite?.linked ? (
                      button(t("Åpne prosjektet", "Open project"), () =>
                        router.replace({
                          pathname: "/projects/[id]",
                          params: { id: invite.linked!.projectId },
                        })
                      )
                    ) : (
                      <>
                        <Text style={styles.body}>
                          {t(
                            "Prosjektet er ikke aktivert for deg i EaseVerse ennå. Produsenten kan aktivere tilgangen fra Sound Room.",
                            "This project is not enabled for you in EaseVerse yet. Your producer can enable access in Sound Room."
                          )}
                        </Text>
                        {button(t("Til mine prosjekter", "My projects"), () =>
                          router.replace("/projects")
                        )}
                      </>
                    )}
                  </>
                ) : null}
              </>
            )}
          </View>
          {Platform.OS === "web" && validToken(token) && error !== "unavailable" && !done
            ? button(
                t("Åpne i EaseVerse-appen", "Open in the EaseVerse app"),
                () => {
                  void Linking.openURL(`easeverse://sound-room/invite/${token}`).catch(() => setError("openApp"));
                },
                true
              )
            : null}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: workspace.background },
  scroll: { paddingHorizontal: 16, alignItems: "center" },
  card: { width: "100%", maxWidth: 540, gap: 16 },
  panel: { padding: 20, borderRadius: 16, borderWidth: 1, borderColor: workspace.border, backgroundColor: workspace.panel, gap: 16 },
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" },
  wordmark: { width: 146, height: 44 },
  languages: { flexDirection: "row" },
  languageButton: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  language: { color: Colors.textTertiary, fontFamily: "Inter_500Medium", fontSize: 13 },
  selectedLanguage: { color: workspace.accent, fontFamily: "Inter_700Bold" },
  identity: { gap: 4, borderLeftWidth: 2, borderColor: workspace.accent, paddingLeft: 12 },
  detailsToggle: { flexDirection: "row", gap: 8, minHeight: 44, alignItems: "center", justifyContent: "space-between" },
  details: { gap: 16 },
  eyebrow: {
    color: workspace.accent,
    fontSize: 14,
    fontFamily: "Inter_600SemiBold",
  },
  title: {
    color: Colors.textPrimary,
    fontFamily: "Inter_700Bold",
    fontSize: 28,
    lineHeight: 35,
  },
  project: {
    color: workspace.accent,
    fontFamily: "Inter_600SemiBold",
    fontSize: 20,
  },
  body: { color: Colors.textSecondary, fontSize: 15, lineHeight: 23 },
  account: { color: Colors.textSecondary, fontSize: 12, lineHeight: 19 },
  field: { gap: 7 },
  label: {
    color: Colors.textPrimary,
    fontFamily: "Inter_500Medium",
    fontSize: 14,
  },
  input: {
    minHeight: 48,
    padding: 12,
    color: Colors.textPrimary,
    backgroundColor: workspace.background,
    borderColor: Colors.borderGlass,
    borderWidth: 1,
    borderRadius: 12,
    fontSize: 16,
  },
  multiline: { minHeight: 100, textAlignVertical: "top" },
  button: {
    minHeight: 48,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: workspace.accent,
  },
  buttonText: { color: workspace.onAccent, fontFamily: "Inter_700Bold", fontSize: 15 },
  secondary: {
    backgroundColor: workspace.background,
    borderColor: Colors.borderGlass,
    borderWidth: 1,
  },
  secondaryText: { color: Colors.textPrimary },
  disabled: { opacity: 0.5 },
  notice: {
    gap: 12,
    borderWidth: 1,
    borderColor: Colors.dangerUnderline,
    borderRadius: 12,
    padding: 14,
  },
  error: { color: Colors.dangerUnderline, fontSize: 14, lineHeight: 22 },
  photo: { alignItems: "center", gap: 8, padding: 8 },
  avatar: { width: 88, height: 88, borderRadius: 44 },
  link: { flexShrink: 1, color: workspace.accent, fontSize: 14 },
  role: { color: Colors.textPrimary, fontFamily: "Inter_600SemiBold", fontSize: 15 },
  section: {
    color: Colors.textPrimary,
    fontFamily: "Inter_600SemiBold",
    fontSize: 17,
  },
  footnote: { color: Colors.textTertiary, fontSize: 12, lineHeight: 18 },
});
