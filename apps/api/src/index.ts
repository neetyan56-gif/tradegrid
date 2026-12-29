import { Hono } from 'hono';
import { secureHeaders } from 'hono/secure-headers';
import { drizzle } from 'drizzle-orm/d1';
import { sql } from 'drizzle-orm';
import type { Plan, Trade, Catalog } from '@tradegrid/shared';
export type Env = { Bindings: { DB: D1Database } };
const app = new Hono<Env>();
app.use('*', secureHeaders());
app.get('/api/v1/health', c => c.json({status:'ok',service:'tradegrid-api'}));
app.get('/api/v1/catalog', async c => {
  const db = drizzle(c.env.DB);
  const trades = await db.all<Trade>(sql`SELECT id, name FROM trades ORDER BY name`);
  const plans = await db.all<Plan>(sql`SELECT id, name, monthly_price_cents, seat_limit, currency FROM plans ORDER BY monthly_price_cents IS NULL, monthly_price_cents`);
  const result: Catalog = { trades, plans };
  return c.json(result);
});
app.notFound(c => c.json({error:'Not found'},404));
app.onError((error,c) => { console.error('Request failed:',error.name); return c.json({error:'Internal server error'},500); });
export default app;
