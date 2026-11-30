// Web Audio decodes every source at the context sample rate before stitching.
type StitchSegment = { takeId: string; startSec: number; endSec: number };
type SourceTake = { id: string; filename: string; storageUrl: string };

export async function buildCompBuffer<T extends SourceTake>(
  segments: StitchSegment[],
  takes: T[],
  resolveUrl: (take: T) => Promise<string>,
): Promise<AudioBuffer> {
  if (!segments.length) throw new Error("Add a segment before rendering the comp.");
  const byId = new Map(takes.map(take => [take.id, take]));
  const plan = segments.map((segment, index) => {
    const take = byId.get(segment.takeId);
    if (!take?.storageUrl) throw new Error(`Audio for segment ${index + 1} is unavailable. Restore or replace its take.`);
    if (!Number.isFinite(segment.startSec) || !Number.isFinite(segment.endSec)
      || segment.startSec < 0 || segment.endSec <= segment.startSec) {
      throw new Error(`Segment ${index + 1} has an invalid time range.`);
    }
    return { ...segment, take };
  });
  const ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
  try {
    const sources = new Map<string, Promise<AudioBuffer>>();
    for (const [index, { take }] of plan.entries()) {
      if (!sources.has(take.id)) {
        sources.set(take.id, (async () => {
          try {
            const response = await fetch(await resolveUrl(take));
            if (!response.ok) throw new Error("Audio unavailable");
            return await ctx.decodeAudioData(await response.arrayBuffer());
          } catch {
            throw new Error(`Could not load audio for segment ${index + 1} (${take.filename}). Try again or replace its take.`);
          }
        })());
      }
    }
    const decoded = await Promise.all(plan.map(({ take }) => sources.get(take.id)!));
    let totalLength = 0;
    const ranges = plan.map(({ startSec, endSec }, index) => {
      const buffer = decoded[index];
      const start = Math.round(startSec * ctx.sampleRate);
      const end = Math.round(endSec * ctx.sampleRate);
      if (end <= start || end > buffer.length) {
        throw new Error(`Segment ${index + 1} does not fit its source audio. Adjust its time range.`);
      }
      const offset = totalLength;
      totalLength += end - start;
      return { buffer, start, end, offset };
    });
    const channels = Math.min(2, decoded.reduce((max, b) => Math.max(max, b.numberOfChannels), 1));
    const output = ctx.createBuffer(channels, totalLength, ctx.sampleRate);
    for (let c = 0; c < channels; c++) {
      const dest = output.getChannelData(c);
      for (const { buffer, start, end, offset } of ranges) {
        const source = buffer.getChannelData(Math.min(c, buffer.numberOfChannels - 1));
        dest.set(source.subarray(start, end), offset);
      }
    }
    return output;
  } finally {
    void ctx.close();
  }
}

export function playBuffer(buffer: AudioBuffer): { stop: () => void; node: AudioBufferSourceNode; ctx: AudioContext } {
  const ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.connect(ctx.destination);
  source.start();
  return {
    stop() {
      try {
        source.stop();
      } catch {
        // already stopped
      }
      void ctx.close();
    },
    node: source,
    ctx,
  };
}

export function bufferDurationSec(buffer: AudioBuffer): number {
  return buffer.length / buffer.sampleRate;
}

// 16-bit PCM WAV encoder. Mono / stereo only — Pro Tools handles both.
export function bufferToWavBlob(buffer: AudioBuffer): Blob {
  const channels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const samples = buffer.length;
  const bytesPerSample = 2;
  const dataLength = samples * channels * bytesPerSample;
  const totalLength = 44 + dataLength;
  const ab = new ArrayBuffer(totalLength);
  const view = new DataView(ab);

  // RIFF / WAVE header
  let offset = 0;
  const writeStr = (s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
    offset += s.length;
  };
  writeStr("RIFF");
  view.setUint32(offset, totalLength - 8, true); offset += 4;
  writeStr("WAVE");
  writeStr("fmt ");
  view.setUint32(offset, 16, true); offset += 4;            // chunk size
  view.setUint16(offset, 1, true); offset += 2;             // PCM
  view.setUint16(offset, channels, true); offset += 2;
  view.setUint32(offset, sampleRate, true); offset += 4;
  view.setUint32(offset, sampleRate * channels * bytesPerSample, true); offset += 4;
  view.setUint16(offset, channels * bytesPerSample, true); offset += 2;
  view.setUint16(offset, 16, true); offset += 2;            // bits per sample
  writeStr("data");
  view.setUint32(offset, dataLength, true); offset += 4;

  // Interleave channels and convert float [-1..1] -> int16
  const channelData: Float32Array[] = [];
  for (let c = 0; c < channels; c++) channelData.push(buffer.getChannelData(c));
  for (let i = 0; i < samples; i++) {
    for (let c = 0; c < channels; c++) {
      const sample = Math.max(-1, Math.min(1, channelData[c][i]));
      const intSample = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
      view.setInt16(offset, intSample, true);
      offset += 2;
    }
  }

  return new Blob([ab], { type: "audio/wav" });
}

export function downloadWavBlob(blob: Blob, filename: string): void {
  if (typeof window === "undefined") return;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
