import { useEffect, useState } from 'react';
import { openStoredSessionAudio } from './web-session-audio';

/** Only the open review needs a browser URL. Revoke it when switching or leaving. */
export function useSessionAudioUri(id: string | undefined, uri: string | undefined, stored: boolean, retry: number) {
  const [loaded, setLoaded] = useState<{ id: string; source: string; uri: string; attempt: number }>();
  useEffect(() => {
    if (!stored || !id || !uri) return;
    let active = true;
    let objectUrl: string | undefined;
    void openStoredSessionAudio(id).catch(() => undefined).then(storedUrl => {
      if (!active) {
        if (storedUrl) URL.revokeObjectURL(storedUrl);
        return;
      }
      objectUrl = storedUrl;
      // If browser storage is temporarily unavailable, the capturing document can still play its own URL.
      setLoaded({ id, source: uri, uri: storedUrl ?? uri, attempt: retry });
    });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [id, uri, stored, retry]);
  // Native, inline and remote audio keep their own URLs. Legacy browser sessions
  // contained only an object URL: after that document closed there are no bytes to migrate.
  if (!stored) return uri;
  return loaded?.id === id && loaded?.source === uri && loaded?.attempt === retry ? loaded.uri : undefined;
}
