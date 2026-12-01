import { requireOptionalNativeModule } from "expo-modules-core";
import { File } from "expo-file-system";
import type { DraftSource } from "./audition-drafts";

const module = requireOptionalNativeModule<{
  trim(uri: string, from: number, to: number): Promise<string>;
}>("EaseVerseAuditionTrim");
export function canTrimAudition(contentType: string) {
  return Boolean(module && contentType.startsWith("video/"));
}
export async function trimAuditionCopy(
  url: string,
  filename: string,
  _contentType: string,
  start: number,
  end: number,
  _signal: AbortSignal,
): Promise<{ source: DraftSource; release: () => void }> {
  if (!module)
    throw new Error("Oppdater EaseVerse for å trimme denne videoen.");
  const uri = await module.trim(url, start, end);
  const file = new File(uri);
  return {
    source: {
      uri,
      filename: filename.replace(/\.[^.]+$/, "") + " – utsnitt.mp4",
      contentType: "video/mp4",
    },
    release: () => {
      if (file.exists) file.delete();
    },
  };
}
