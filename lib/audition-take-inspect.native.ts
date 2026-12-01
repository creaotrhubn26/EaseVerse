import { requireOptionalNativeModule } from "expo-modules-core";
import type { AuditionTakeInfo } from "./audition-drafts";

const module = requireOptionalNativeModule<{
  inspectTake?(uri: string, video: boolean): Promise<AuditionTakeInfo>;
}>("EaseVerseAuditionTrim");
export async function inspectAuditionTake(
  uri: string,
  video: boolean,
  _knownDuration?: number
) {
  return (await module?.inspectTake?.(uri, video)) ?? {};
}
