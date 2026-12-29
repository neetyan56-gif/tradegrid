import { describe, expect, it } from 'vitest';
import app from '../src/index';
describe('public API', () => {
  it('returns service health', async () => { const r=await app.request('/api/v1/health'); expect(r.status).toBe(200); expect(await r.json()).toEqual({status:'ok',service:'tradegrid-api'}); });
  it('rejects unimplemented private routes', async () => { const r=await app.request('/api/v1/workspaces/demo/jobs'); expect(r.status).toBe(404); });
});
