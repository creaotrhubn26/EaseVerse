import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  AppState,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
  useWindowDimensions,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import RecordButton, { recorderColors } from '@/components/RecordButton';
import type { AuditionInputLevel } from '@/lib/audition-input-level';

export type RecorderSurfaceProps = {
  title: string;
  projectName: string;
  lyrics: string;
  instructions: string;
  preview: ReactNode;
  ready: boolean;
  recording: boolean;
  recordingStartedAt: number | null;
  inputLevel: AuditionInputLevel;
  starting: boolean;
  disabled: boolean;
  facing: 'user' | 'environment';
  onBack: () => void;
  onLibrary: () => void;
  onRecord: () => void;
  onFlip: () => void;
  onImport: () => void;
  onOpenCamera: () => void;
  voiceAvailable: boolean;
  voiceEnabled: boolean;
  onVoiceChange: (on: boolean) => void;
  voiceCue: number;
  voiceUnavailableReason?: string;
  issue?: string;
  canFlip?: boolean;
  onOpenSettings?: () => void;
};

const palette = { ...recorderColors, background: '#101013', panel: '#1C1A1C' };
type IconName = React.ComponentProps<typeof Ionicons>['name'];
type ToolProps = {
  icon: IconName;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  iconOnly?: boolean;
  vertical?: boolean;
  testID?: string;
  style?: StyleProp<ViewStyle>;
  selected?: boolean;
};
function Tool({
  icon,
  label,
  onPress,
  disabled,
  iconOnly,
  vertical,
  testID,
  style,
  selected,
}: ToolProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, selected }}
      disabled={disabled}
      testID={testID}
      onPress={onPress}
      style={({ pressed }) => [
        s.tool,
        vertical && s.verticalTool,
        style,
        selected && s.chosen,
        disabled && s.disabled,
        pressed && s.pressed,
      ]}
    >
      <Ionicons
        name={icon}
        size={vertical ? 24 : 19}
        color={selected ? palette.text : palette.orange}
        aria-hidden
      />
      {!iconOnly && (
        <Text maxFontSizeMultiplier={1.4} style={[s.toolLabel, vertical && s.secondaryLabel]}>
          {label}
        </Text>
      )}
    </Pressable>
  );
}

const sizes = [
  { title: 'Liten', size: 20 },
  { title: 'Middels', size: 24 },
  { title: 'Stor', size: 29 },
];
const tempos = [0, 3, 5, 8];
const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
const takeLimit = 180;

function InputMeter({ input, ready }: { input: AuditionInputLevel; ready: boolean }) {
  const measured = input.status === 'live' || input.status === 'quiet' || input.status === 'silent';
  const captions: Record<AuditionInputLevel['status'], string> = {
    idle: ready ? 'Måles under opptak' : 'Mikrofon av',
    checking: 'Sjekker nivå',
    live: 'Lyd inn',
    quiet: 'Lavt lydnivå',
    silent: 'Ingen lyd inn',
    unavailable: 'Nivå utilgjengelig',
  };
  const caption = measured && input.clipping ? 'Nivået klipper' : captions[input.status];
  const color =
    input.clipping && measured
      ? palette.red
      : input.status === 'quiet' || input.status === 'silent'
      ? palette.orange
      : palette.green;
  const bars = 7;
  const lit = measured ? Math.ceil(Math.max(0, Math.min(1, input.level)) * bars) : 0;
  return (
    <View
      testID="audition-input-meter"
      accessible
      accessibilityLabel={`Mikrofonnivå. ${caption}`}
      style={s.meter}
    >
      <View aria-hidden style={s.meterBars}>
        {Array.from({ length: bars }, (_, i) => (
          <View
            key={i}
            style={[
              s.meterBar,
              { height: 5 + i, backgroundColor: i < lit ? color : palette.border },
            ]}
          />
        ))}
      </View>
      <Text
        testID="audition-meter-status"
        style={[s.meterLabel, measured && color !== palette.green && { color }]}
      >
        {caption}
      </Text>
    </View>
  );
}

export default function RecorderSurface({
  title,
  projectName,
  lyrics,
  instructions,
  preview,
  ready,
  recording,
  recordingStartedAt,
  inputLevel,
  starting,
  disabled,
  facing,
  onBack,
  onLibrary,
  onRecord,
  onFlip,
  onImport,
  onOpenCamera,
  voiceAvailable,
  voiceEnabled,
  onVoiceChange,
  voiceCue,
  voiceUnavailableReason,
  issue,
  canFlip = true,
  onOpenSettings,
}: RecorderSurfaceProps) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const landscape = width >= 480 && width > height * 1.2;
  const short = height - insets.top - insets.bottom < 640;
  const lines = useMemo(
    () =>
      lyrics
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean),
    [lyrics]
  );
  const [line, setLine] = useState(0);
  const [showBrief, setShowBrief] = useState(false);
  const brief = instructions.trim();
  const showLyrics = lines.length > 0 && (!showBrief || !brief);
  const hasPrompt = showLyrics || !!brief;
  const [font, setFont] = useState(1);
  const [tempo, setTempo] = useState(0);
  const [sheet, setSheet] = useState<'prompt' | 'settings' | 'start' | null>(null);
  const [startDelay, setStartDelay] = useState(0);
  const [countdown, setCountdown] = useState(0);
  const countdownTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const cancelCountdown = useCallback(() => {
    if (countdownTimer.current === null) return;
    clearInterval(countdownTimer.current);
    countdownTimer.current = null;
    setCountdown(0);
  }, []);
  const [seconds, setSeconds] = useState(0);
  const previousCue = useRef(voiceCue);
  const position = Math.min(line, Math.max(0, lines.length - 1));
  const fontSize = sizes[font].size + (width >= 760 && !short ? 5 : short ? -2 : 0);
  const canFollow = showLyrics && ready && voiceAvailable && lines.length > 1;
  const follow = canFollow && voiceEnabled;
  const locked = starting || disabled;
  const leaveLocked = disabled || recording;
  const canStart = ready && !locked && !recording;
  const latest = useRef({ canStart, onRecord });
  useLayoutEffect(() => {
    latest.current = { canStart, onRecord };
    if (!canStart) cancelCountdown();
  }, [canStart, onRecord, cancelCountdown]);
  useLayoutEffect(() => {
    cancelCountdown();
  }, [facing, title, projectName, lyrics, instructions, issue, cancelCountdown]);
  useLayoutEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') cancelCountdown();
    });
    return () => {
      subscription?.remove();
      if (countdownTimer.current !== null) clearInterval(countdownTimer.current);
      countdownTimer.current = null;
    };
  }, [cancelCountdown]);
  function openSheet(next: 'prompt' | 'settings' | 'start') {
    cancelCountdown();
    setSheet(next);
  }
  function leaveOrSwitch(action: () => void) {
    cancelCountdown();
    action();
  }
  function pressRecord() {
    if (countdownTimer.current !== null) return cancelCountdown();
    if (recording) return onRecord();
    if (locked) return;
    if (!ready) return onOpenCamera();
    if (AppState.currentState !== 'active') return;
    if (!startDelay) return onRecord();
    const deadline = Date.now() + startDelay * 1000;
    setCountdown(startDelay);
    const timer = setInterval(() => {
      if (countdownTimer.current !== timer) return;
      const remaining = deadline - Date.now();
      if (!latest.current.canStart || AppState.currentState !== 'active' || remaining < -1000)
        return cancelCountdown();
      if (remaining > 0) return setCountdown(Math.ceil(remaining / 1000));
      cancelCountdown();
      latest.current.onRecord();
    }, 100);
    countdownTimer.current = timer;
  }
  const label = recording
    ? 'Stopp og lagre opptak'
    : countdown
    ? 'Avbryt nedtelling'
    : ready
    ? 'Start opptak'
    : starting
    ? 'Åpner kamera …'
    : 'Åpne kamera';
  const status = recording
    ? recordingStartedAt !== null
      ? 'Tar opp'
      : 'Starter opptak'
    : ready
    ? 'Kamera klart'
    : starting
    ? 'Åpner kamera …'
    : 'Kamera av';

  useEffect(() => {
    setLine(0);
    setShowBrief(false);
  }, [lyrics, instructions]);
  useEffect(() => {
    const advances = voiceCue - previousCue.current;
    previousCue.current = voiceCue;
    if (follow && advances > 0)
      setLine((current) => Math.min(current + advances, lines.length - 1));
  }, [voiceCue, follow, lines.length]);
  useEffect(() => {
    if (!showLyrics || !tempo || !recording || follow || position >= lines.length - 1) return;
    const timer = setTimeout(() => setLine(position + 1), tempo * 1000);
    return () => clearTimeout(timer);
  }, [showLyrics, tempo, recording, follow, position, lines.length]);
  useEffect(() => {
    setSeconds(0);
    if (!recording || recordingStartedAt === null) return;
    const update = () =>
      setSeconds(
        Math.min(takeLimit, Math.max(0, Math.floor((Date.now() - recordingStartedAt) / 1000)))
      );
    update();
    const timer = setInterval(update, 250);
    return () => clearInterval(timer);
  }, [recording, recordingStartedAt]);

  const stage = (
    <View style={[s.stage, landscape && s.landscapeStage]} testID="audition-viewfinder">
      {hasPrompt && (
        <View style={[s.prompt, short && s.shortPrompt, !showLyrics && s.briefPrompt]}>
          <View style={s.promptHead}>
            <Ionicons aria-hidden name="document-text-outline" color={palette.muted} size={15} />
            <Text style={s.subhead}>{showLyrics ? 'Din linje' : 'Oppgave'}</Text>
            {showLyrics && (
              <Text style={s.position}>
                {position + 1} av {lines.length}
              </Text>
            )}
          </View>
          <ScrollView
            key={showLyrics ? position : 'brief'}
            style={s.cueScroll}
            contentContainerStyle={showLyrics ? s.cueInner : s.briefInner}
            showsVerticalScrollIndicator={!showLyrics}
            nestedScrollEnabled
          >
            <Text
              testID={showLyrics ? 'audition-current-line' : 'audition-current-brief'}
              style={
                showLyrics
                  ? [s.line, { fontSize, lineHeight: Math.round(fontSize * 1.22) }]
                  : s.briefText
              }
            >
              {showLyrics ? lines[position] : brief}
            </Text>
          </ScrollView>
        </View>
      )}
      <View style={s.camera}>
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          {preview}
        </View>
        {!ready && !starting && !issue && (
          <Ionicons name="videocam-outline" color="#49464A" size={short ? 26 : 36} aria-hidden />
        )}
        {countdown > 0 && (
          <View pointerEvents="none" style={s.countOverlay} testID="audition-countdown">
            <Text style={s.countHint}>Starter om</Text>
            <Text style={s.countValue} accessibilityLabel={`${countdown} sekunder`}>
              {countdown}
            </Text>
          </View>
        )}
        {recording && seconds >= takeLimit - 15 && (
          <View pointerEvents="none" style={s.timeWarning}>
            <Text
              accessibilityLiveRegion="polite"
              testID="audition-limit-warning"
              style={s.timeWarningText}
            >
              Siste 15 sekunder
            </Text>
          </View>
        )}
        {!!issue && (
          <View style={s.issue}>
            <Text accessibilityRole="alert" style={s.issueText}>
              {issue}
            </Text>
            {onOpenSettings && (
              <Tool icon="settings-outline" label="Åpne innstillinger" onPress={onOpenSettings} />
            )}
          </View>
        )}
      </View>
      <View style={s.transport}>
        {showLyrics && (
          <View style={s.lineNav}>
            <Tool
              label="Forrige"
              icon="play-skip-back-outline"
              disabled={!lines.length || position === 0}
              onPress={() => setLine(position - 1)}
              testID="audition-line-prev"
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Neste"
              accessibilityState={{ disabled: position >= lines.length - 1 }}
              disabled={position >= lines.length - 1}
              onPress={() => setLine(position + 1)}
              style={({ pressed }) => [
                s.tool,
                position >= lines.length - 1 && s.disabled,
                pressed && s.pressed,
              ]}
              testID="audition-line-next"
            >
              <Text style={s.toolLabel}>Neste</Text>
              <Ionicons
                name="play-skip-forward-outline"
                size={18}
                color={palette.orange}
                aria-hidden
              />
            </Pressable>
          </View>
        )}
        <View style={s.statusRow}>
          <View style={s.statusReadout}>
            <View
              style={[
                s.dot,
                {
                  backgroundColor: recording ? palette.red : ready ? palette.green : palette.muted,
                },
              ]}
            />
            <Text style={s.statusText}>{status}</Text>
            <Text testID="audition-record-time" style={s.timeText}>
              {recording ? clock(seconds) : '0:00'} / 3:00
            </Text>
          </View>
          <InputMeter input={inputLevel} ready={ready} />
        </View>
      </View>
    </View>
  );

  const actions = (
    <View style={[s.controls, landscape && s.controlsSide]}>
      {showLyrics && (
        <View style={[s.voice, short && s.voiceShort]} testID="audition-follow-voice">
          <View style={s.voiceIcon}>
            <Ionicons name="pulse" size={23} color={palette.orange} aria-hidden />
          </View>
          <View style={s.voiceCopy}>
            <Text style={s.toolLabel}>Følg stemmen</Text>
            <Text style={s.hint}>
              {lines.length === 1
                ? 'Sangteksten har én linje.'
                : !ready
                ? 'Åpne kameraet for å følge stemmen.'
                : !voiceAvailable
                ? voiceUnavailableReason || 'Stemmenivå er ikke tilgjengelig.'
                : 'Neste linje etter en pause i vokalen.'}
            </Text>
          </View>
          {width >= 375 && !landscape && (
            <Text aria-hidden style={s.hint}>
              {follow ? 'På' : 'Av'}
            </Text>
          )}
          <Switch
            accessibilityLabel="Følg stemmen"
            disabled={!canFollow || locked}
            value={follow}
            onValueChange={(value) => {
              if (value) setTempo(0);
              onVoiceChange(value);
            }}
            trackColor={{ false: '#484348', true: palette.orange }}
            thumbColor={palette.text}
          />
        </View>
      )}
      <View style={[s.recordControls, !short && s.recordControlsTall]}>
        <Tool
          icon="albums-outline"
          label="Til opptak"
          vertical
          onPress={() => leaveOrSwitch(onLibrary)}
          disabled={leaveLocked}
          style={s.wing}
        />
        <RecordButton
          // A held press must not transfer from «Åpne kamera» to the record action.
          actionKey={recording ? 'stop' : countdown ? 'cancel' : ready ? 'record' : 'open'}
          mode={recording ? 'stop' : countdown ? 'cancel' : 'record'}
          label={recording ? 'Stopp opptak' : countdown ? 'Avbryt' : label}
          accessibilityLabel={label}
          disabled={!recording && locked}
          compact={short}
          onPress={pressRecord}
          testID="audition-record"
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Bytt kamera"
          accessibilityHint={facing === 'user' ? 'Bruk bakkamera' : 'Bruk frontkamera'}
          accessibilityState={{ disabled: leaveLocked || starting || !ready || !canFlip }}
          disabled={leaveLocked || starting || !ready || !canFlip}
          onPress={() => leaveOrSwitch(onFlip)}
          testID="audition-flip"
          style={({ pressed }) => [
            s.tool,
            s.verticalTool,
            s.wing,
            (leaveLocked || starting || !ready || !canFlip) && s.disabled,
            pressed && s.pressed,
          ]}
        >
          <Ionicons aria-hidden name="camera-reverse-outline" color={palette.orange} size={24} />
          <Text style={s.secondaryLabel}>{facing === 'user' ? 'Frontkamera' : 'Bakkamera'}</Text>
        </Pressable>
      </View>
      <View style={s.footer}>
        {showLyrics ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Tekst og tempo"
            onPress={() => openSheet('settings')}
            style={({ pressed }) => [s.tool, s.outline, pressed && s.pressed]}
          >
            <Ionicons name="settings-outline" color={palette.orange} size={19} aria-hidden />
            <Text style={s.toolLabel}>Tekst og tempo</Text>
          </Pressable>
        ) : (
          <Tool
            icon="cloud-upload-outline"
            label="Importer opptak"
            disabled={leaveLocked || starting}
            onPress={() => leaveOrSwitch(onImport)}
            style={s.outline}
          />
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Opptaksstart"
          accessibilityState={{ disabled: leaveLocked }}
          disabled={leaveLocked}
          onPress={() => openSheet('start')}
          style={({ pressed }) => [
            s.tool,
            s.outline,
            leaveLocked && s.disabled,
            pressed && s.pressed,
          ]}
        >
          <Ionicons name="timer-outline" size={21} color={palette.orange} aria-hidden />
          {startDelay > 0 && <Text style={s.toolLabel}>5 s</Text>}
        </Pressable>
      </View>
    </View>
  );

  return (
    <View
      style={[
        s.page,
        {
          paddingTop: Math.max(insets.top, short ? 4 : 10),
          paddingBottom: Math.max(insets.bottom, short ? 4 : 10),
          paddingLeft: Math.max(insets.left, 12),
          paddingRight: Math.max(insets.right, 12),
        },
      ]}
    >
      <View style={s.canvas}>
        <View style={s.header}>
          <Tool
            icon="chevron-back"
            label="Tilbake til audition"
            iconOnly
            onPress={() => leaveOrSwitch(onBack)}
            disabled={leaveLocked}
          />
          <View style={s.headerCopy}>
            <View style={s.brandTitle}>
              <Image
                accessible={false}
                aria-hidden
                source={require('../../assets/images/studio/mark.png')}
                resizeMode="contain"
                style={s.brandMark}
              />
              <Text
                accessibilityRole="header"
                accessibilityLabel="EaseVerse Audition"
                style={s.title}
              >
                Audition
              </Text>
            </View>
            <Text numberOfLines={1} style={s.subtitle}>
              {[title, projectName].filter(Boolean).join(' · ')}
            </Text>
          </View>
          {hasPrompt && (
            <Tool
              icon="document-text-outline"
              label={showLyrics ? 'Sangtekst' : 'Oppgave'}
              onPress={() => openSheet('prompt')}
              style={s.outline}
            />
          )}
        </View>
        <View style={[s.body, landscape && s.landscapeBody]}>
          {stage}
          {actions}
        </View>
      </View>
      <Modal
        visible={!!sheet}
        onRequestClose={() => setSheet(null)}
        transparent
        animationType="fade"
      >
        {sheet && (
          <View
            style={[
              s.scrim,
              { paddingTop: Math.max(insets.top, 12), paddingBottom: Math.max(insets.bottom, 12) },
            ]}
          >
            <View
              accessibilityViewIsModal
              onAccessibilityEscape={() => setSheet(null)}
              style={s.sheet}
            >
              <View style={s.sheetHead}>
                <Text accessibilityRole="header" style={s.sheetTitle}>
                  {sheet === 'start'
                    ? 'Opptaksstart'
                    : sheet === 'prompt'
                    ? showLyrics
                      ? 'Sangtekst'
                      : 'Oppgave'
                    : 'Tekst og tempo'}
                </Text>
                <Tool label="Lukk" icon="close" iconOnly onPress={() => setSheet(null)} />
              </View>
              <ScrollView
                contentContainerStyle={s.sheetContent}
                keyboardShouldPersistTaps="handled"
              >
                {sheet === 'start' ? (
                  <View style={s.choices}>
                    <Tool
                      label="Start straks"
                      icon="radio-button-on-outline"
                      selected={startDelay === 0}
                      onPress={() => {
                        setStartDelay(0);
                        setSheet(null);
                      }}
                      style={s.outline}
                    />
                    <Tool
                      label="5 sekunder"
                      icon="timer-outline"
                      selected={startDelay === 5}
                      onPress={() => {
                        setStartDelay(5);
                        setSheet(null);
                      }}
                      style={s.outline}
                    />
                  </View>
                ) : sheet === 'prompt' ? (
                  <>
                    {!!brief && lines.length > 0 && (
                      <View style={s.choices}>
                        <Tool
                          icon="musical-notes-outline"
                          label="Vis sangtekst"
                          selected={showLyrics}
                          onPress={() => setShowBrief(false)}
                          style={s.outline}
                        />
                        <Tool
                          icon="reader-outline"
                          label="Vis oppgave"
                          selected={!showLyrics}
                          onPress={() => {
                            setShowBrief(true);
                            if (voiceEnabled) onVoiceChange(false);
                          }}
                          style={s.outline}
                        />
                      </View>
                    )}
                    {showLyrics ? (
                      lines.map((text, index) => (
                        <Pressable
                          key={index}
                          accessibilityRole="button"
                          accessibilityLabel={`Linje ${index + 1}: ${text}`}
                          accessibilityState={{ selected: index === position }}
                          onPress={() => {
                            setLine(index);
                            setSheet(null);
                          }}
                          style={({ pressed }) => [
                            s.verse,
                            index === position && s.selectedVerse,
                            pressed && s.pressed,
                          ]}
                        >
                          <Text style={s.verseNum}>{index + 1}</Text>
                          <Text style={s.verseText}>{text}</Text>
                        </Pressable>
                      ))
                    ) : (
                      <Text selectable style={s.briefText}>
                        {brief}
                      </Text>
                    )}
                  </>
                ) : (
                  <>
                    <Text style={s.subhead}>Tekststørrelse</Text>
                    <View style={s.choices}>
                      {sizes.map((size, index) => (
                        <Tool
                          key={size.title}
                          icon="text-outline"
                          label={size.title}
                          onPress={() => setFont(index)}
                          selected={font === index}
                          style={s.outline}
                        />
                      ))}
                    </View>
                    <Text style={s.subhead}>Automatisk linjeskift under opptak</Text>
                    <View style={s.choices}>
                      {tempos.map((delay) => (
                        <Tool
                          key={delay}
                          icon="time-outline"
                          label={delay ? `${delay} sek` : 'Av'}
                          onPress={() => {
                            if (delay && voiceEnabled) onVoiceChange(false);
                            setTempo(delay);
                          }}
                          selected={tempo === delay}
                          style={s.outline}
                        />
                      ))}
                    </View>
                    <Tool
                      icon="cloud-upload-outline"
                      label="Importer opptak"
                      disabled={leaveLocked || starting}
                      onPress={() => {
                        setSheet(null);
                        onImport();
                      }}
                      style={s.importAction}
                    />
                  </>
                )}
              </ScrollView>
            </View>
          </View>
        )}
      </Modal>
    </View>
  );
}

const semibold = 'Inter_600SemiBold',
  regular = 'Inter_400Regular';
const s = StyleSheet.create({
  page: { flex: 1, minHeight: 0, backgroundColor: palette.background },
  canvas: { flex: 1, minHeight: 0, width: '100%', maxWidth: 1040, alignSelf: 'center' },
  header: { minHeight: 51, flexDirection: 'row', alignItems: 'center', gap: 7, paddingBottom: 5 },
  headerCopy: { flex: 1, minWidth: 0, gap: 1 },
  title: { fontFamily: semibold, fontSize: 20, color: palette.text },
  brandTitle: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  brandMark: { width: 23, height: 23 },
  subtitle: { fontFamily: regular, fontSize: 12, lineHeight: 16, color: palette.muted },
  body: { flex: 1, minHeight: 0, gap: 8 },
  landscapeBody: { flexDirection: 'row', gap: 14 },
  stage: {
    flex: 1,
    minHeight: 0,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 16,
    backgroundColor: palette.frame,
  },
  landscapeStage: { flex: 1.6 },
  prompt: {
    paddingHorizontal: 15,
    paddingTop: 10,
    paddingBottom: 6,
    height: 136,
    maxHeight: '38%',
    backgroundColor: palette.panel,
  },
  shortPrompt: { height: 98, paddingTop: 6, paddingBottom: 2 },
  briefPrompt: { height: 88, maxHeight: '28%' },
  briefInner: { paddingVertical: 4 },
  briefText: { fontFamily: regular, fontSize: 16, lineHeight: 22, color: palette.text },
  promptHead: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingBottom: 2 },
  subhead: { fontFamily: semibold, fontSize: 14, color: palette.muted },
  position: { marginLeft: 'auto', fontFamily: regular, fontSize: 13, color: palette.muted },
  cueScroll: { flex: 1 },
  cueInner: { flexGrow: 1, justifyContent: 'center', paddingVertical: 4 },
  line: {
    fontFamily: 'Inter_700Bold',
    color: palette.text,
    textAlign: 'center',
    letterSpacing: -0.35,
  },
  camera: {
    flex: 1,
    minHeight: 0,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  issue: {
    backgroundColor: 'rgba(18,17,20,0.94)',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 12,
    marginHorizontal: 10,
    alignItems: 'center',
  },
  issueText: { fontFamily: regular, color: palette.text, textAlign: 'center', fontSize: 13 },
  transport: { paddingHorizontal: 10, paddingBottom: 4, gap: 1, backgroundColor: palette.frame },
  lineNav: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: palette.border,
    backgroundColor: palette.panel,
    borderRadius: 22,
  },
  statusRow: {
    flexDirection: 'row',
    minHeight: 30,
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    columnGap: 8,
    paddingHorizontal: 4,
    paddingVertical: 2,
  },
  statusReadout: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  timeText: {
    color: palette.muted,
    fontSize: 11,
    fontFamily: regular,
    fontVariant: ['tabular-nums'],
  },
  meter: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 19 },
  meterBars: { flexDirection: 'row', alignItems: 'flex-end', gap: 1 },
  meterBar: { width: 3, borderRadius: 1 },
  meterLabel: { fontFamily: regular, fontSize: 11, color: palette.muted },
  countOverlay: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 74,
    paddingHorizontal: 12,
    paddingVertical: 4,
    backgroundColor: 'rgba(12,12,14,.86)',
    borderRadius: 14,
  },
  countHint: { fontFamily: semibold, fontSize: 12, color: palette.text },
  countValue: {
    fontFamily: 'Inter_700Bold',
    fontSize: 42,
    lineHeight: 49,
    color: palette.text,
    fontVariant: ['tabular-nums'],
  },
  timeWarning: {
    position: 'absolute',
    top: 5,
    right: 7,
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 6,
    backgroundColor: 'rgba(18,17,18,.93)',
  },
  timeWarningText: { color: palette.orange, fontFamily: semibold, fontSize: 12 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  statusText: { color: palette.text, fontSize: 13, fontFamily: semibold },
  controls: { gap: 6, flexShrink: 0 },
  controlsSide: { flex: 1, minWidth: 230, justifyContent: 'center' },
  voice: {
    minHeight: 62,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: '#211E20',
    borderColor: palette.border,
    borderWidth: 1,
    borderRadius: 13,
  },
  voiceShort: { minHeight: 50, paddingVertical: 3 },
  voiceCopy: { flex: 1, gap: 1 },
  voiceIcon: {
    width: 32,
    height: 32,
    borderRadius: 9,
    backgroundColor: '#342724',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hint: { fontFamily: regular, fontSize: 12, lineHeight: 16, color: palette.muted },
  recordControls: {
    flexDirection: 'row',
    minHeight: 74,
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  recordControlsTall: { minHeight: 84 },
  wing: { flex: 1, minWidth: 0 },
  footer: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  importAction: { alignSelf: 'flex-start', borderTopWidth: 1, borderTopColor: palette.border },
  tool: {
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  verticalTool: { flexDirection: 'column', gap: 3 },
  toolLabel: { fontFamily: semibold, fontSize: 14, color: palette.text },
  secondaryLabel: { fontFamily: regular, fontSize: 12, color: palette.muted, textAlign: 'center' },
  outline: { borderWidth: 1, borderColor: palette.border, borderRadius: 12 },
  chosen: { backgroundColor: '#4A2B1E', borderColor: palette.orange },
  pressed: { opacity: 0.75 },
  disabled: { opacity: 0.45 },
  scrim: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  sheet: {
    width: '100%',
    maxWidth: 520,
    maxHeight: '90%',
    flexShrink: 1,
    backgroundColor: palette.panel,
    borderColor: palette.border,
    borderWidth: 1,
    borderRadius: 18,
    overflow: 'hidden',
  },
  sheetHead: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 15,
    paddingVertical: 4,
    borderBottomWidth: 1,
    borderColor: palette.border,
    justifyContent: 'space-between',
  },
  sheetTitle: { fontFamily: semibold, fontSize: 18, color: palette.text },
  sheetContent: { padding: 16, gap: 12 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 6 },
  verse: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 8,
    borderRadius: 8,
  },
  selectedVerse: { backgroundColor: '#362923' },
  verseNum: { fontFamily: semibold, fontSize: 12, color: palette.orange },
  verseText: { flex: 1, fontFamily: regular, fontSize: 16, lineHeight: 24, color: palette.text },
});
