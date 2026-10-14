import type { AuthUser } from "@/store/api/auth.api";

export type ProfileProps = {
  user: AuthUser | null;
  isSigningOut: boolean;
  onSignOut: () => Promise<void>;
};