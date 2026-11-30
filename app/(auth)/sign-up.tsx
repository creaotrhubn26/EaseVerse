import { Redirect, useLocalSearchParams } from 'expo-router';
import { safeCreatorHubAuthNextPath } from '@/lib/auth-return';

export default function SignUpScreen() {
  const { next } = useLocalSearchParams<{ next?: string }>();
  const nextPath = safeCreatorHubAuthNextPath(next);
  return <Redirect href={nextPath ? { pathname: '/sign-in', params: { next: nextPath } } : '/sign-in'} />;
}
