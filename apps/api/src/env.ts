import type { Role } from '@tradegrid/shared';
export type Env = {
  Bindings: {
    DB: D1Database;
    APP_ORIGIN: string;
    AUTH_MODE?: string;
    AUTH_LIMITER?: RateLimit;
    OIDC_ISSUER?: string;
    OIDC_CLIENT_ID?: string;
    OIDC_CLIENT_SECRET?: string;
  };
  Variables: { user: { id: string; displayName: string; email: string }; member: { id: string; workspaceId: string; role: Role } };
};
