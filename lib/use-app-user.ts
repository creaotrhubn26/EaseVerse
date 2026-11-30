import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/lib/creatorhub-auth";
import { getApiHeaders } from "./query-client";
import { authedFetch } from "./authed-fetch";

export type AppUser = {
  userId: string;
  email: string | null;
  status: "pending" | "approved" | "admin" | "banned";
  createdAt: string;
  approvedAt: string | null;
  approvedBy: string | null;
  pilotExpiresAt: string | null;
  studioAccess?: { canProduce?: boolean; projectIds: string[] };
};

export const AUTH_CONFIGURED = true;

export function useAppUser(): { user: AppUser | null; loading: boolean; error: string | null; reload: () => Promise<void> } {
  const { getToken, user: identity, isLoaded } = useAuth();
  const identityId = identity?.id;
  const generation = useRef(0);
  const [user, setUser] = useState<AppUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const id = ++generation.current;
    if (!identityId) {
      setUser(null);
      setError(null);
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      setError(null);
      const token = await getToken();
      const response = await authedFetch("/api/users/me", token, {
        headers: getApiHeaders({
          "Content-Type": "application/json",
        }),
      });
      if (id !== generation.current) return;
      if (!response.ok) {
        setUser(null);
        setError("Could not verify account access. Please try again.");
        return;
      }
      const data = (await response.json()) as AppUser;
      if (id !== generation.current) return;
      if (data?.userId !== identityId) throw new Error('Account mismatch');
      setUser(data);
    } catch {
      if (id !== generation.current) return;
      setUser(null);
      setError("Could not verify account access. Please try again.");
    } finally {
      if (id === generation.current) setLoading(false);
    }
  }, [getToken, identityId]);

  useEffect(() => {
    if (!isLoaded) return;
    void load();
    return () => { generation.current++; };
  }, [isLoaded, load]);

  return { user, loading, error, reload: load };
}
