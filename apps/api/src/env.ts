import type { Role } from '@tradegrid/shared';
export type Env = {
  Bindings: {
    DB: D1Database;
    /** Private photo storage. Absent on staging and production until the founder creates a bucket. */
    PHOTOS?: R2Bucket;
    APP_ORIGIN: string;
    AUTH_MODE?: string;
    AUTH_LIMITER?: RateLimit;
    OIDC_ISSUER?: string;
    OIDC_CLIENT_ID?: string;
    OIDC_CLIENT_SECRET?: string;
  };
  Variables: { user: { id: string; displayName: string; email: string }; member: { id: string; workspaceId: string; role: Role } };
};
