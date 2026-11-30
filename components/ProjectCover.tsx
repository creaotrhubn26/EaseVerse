import React, { useCallback, useState } from 'react';
import { Image, type ImageProps } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useAuth } from '@/lib/creatorhub-auth';
import { authedFetch } from '@/lib/authed-fetch';

type Props = Pick<ImageProps, 'style'> & { projectId?: string; fallback?: ImageProps['source'] };

export function ProjectCover({ projectId, fallback, style }: Props) {
  const { user, isSignedIn } = useAuth();
  if (!projectId || !isSignedIn || !user) {
    return fallback ? <Image source={fallback} style={style} resizeMode="cover" accessible={false} /> : null;
  }
  return <MemberCover key={JSON.stringify([user.id, projectId])} projectId={projectId} fallback={fallback} style={style} />;
}

function MemberCover({ projectId, fallback, style }: Props & { projectId: string }) {
  const { getToken } = useAuth();
  const [uri, setUri] = useState<string | null>(null);
  useFocusEffect(useCallback(() => {
    const controller = new AbortController();
    const load = async () => {
      const token = await getToken();
      const res = await authedFetch('/api/projects/detail?fields=cover&id=' + encodeURIComponent(projectId), token, { signal: controller.signal });
      const result = res.ok ? await res.json() : null;
      if (!controller.signal.aborted) setUri(result?.coverUrl || null);
    };
    void load().catch(() => { if (!controller.signal.aborted) setUri(null); });
    return () => controller.abort();
  }, [getToken, projectId]));

  if (!uri && !fallback) return null;
  return <Image key={uri ?? 'fallback'} source={uri ? { uri } : fallback} style={style} resizeMode="cover"
    accessible={false} testID={uri ? 'project-cover' : undefined} onError={uri ? () => setUri(null) : undefined} />;
}
