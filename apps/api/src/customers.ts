import { Hono, type Context } from 'hono';
import { drizzle } from 'drizzle-orm/d1';
import { sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import type { Address, CustomerDetail, CustomerRow, Page, SavedAddress } from '@tradegrid/shared';
import type { Env } from './env';
import { batch } from './batch';
import { audit, contains, fail, isSample, pageOf, readBody, requireManager } from './member';
import { jobRows } from './queries';

export const addressSchema = z.object({
  line: z.string().trim().min(1, 'Enter the street address').max(200), city: z.string().trim().max(100), region: z.string().trim().max(100), postalCode: z.string().trim().max(20),
});
export const customerSchema = z.object({
  name: z.string().trim().min(1, 'Enter the customer’s name').max(120),
  companyName: z.string().trim().max(120),
  email: z.union([z.literal(''), z.string().trim().toLowerCase().email('Enter a valid email address').max(254)]),
  phone: z.string().trim().max(40).regex(/^[\d\s()+.x#-]*$/i, 'Enter a valid phone number'),
  notes: z.string().trim().max(2000),
  address: addressSchema.nullable(),
});

/** Finds this address on the customer, or adds it. Saved addresses never change, so past jobs stay correct. */
export async function useAddress(c: Context<Env>, customerId: string, address: Address): Promise<{ id: string; statements: SQL[] }> {
  const { workspaceId } = c.var.member;
  const values = [address.line, address.city || null, address.region || null, address.postalCode || null] as const;
  const known = await drizzle(c.env.DB).get<{ id: string } | undefined>(sql`SELECT id FROM customer_addresses WHERE workspace_id = ${workspaceId} AND customer_id = ${customerId}
    AND address_line IS ${values[0]} AND city IS ${values[1]} AND region IS ${values[2]} AND postal_code IS ${values[3]}`);
  if (known) return { id: known.id, statements: [] };
  const id = crypto.randomUUID();
  return { id, statements: [sql`INSERT INTO customer_addresses(id, workspace_id, customer_id, address_line, city, region, postal_code, country)
    SELECT ${id}, ${workspaceId}, ${customerId}, ${values[0]}, ${values[1]}, ${values[2]}, ${values[3]}, CASE currency WHEN 'USD' THEN 'US' ELSE 'CA' END FROM workspaces WHERE id = ${workspaceId}`] };
}
export async function newCustomer(c: Context<Env>, input: z.output<typeof customerSchema>, id: string = crypto.randomUUID()) {
  const address = input.address && await useAddress(c, id, input.address);
  return { id, addressId: address?.id ?? null, statements: [
    sql`INSERT INTO customers(id, workspace_id, name, company_name, email, phone, notes, primary_address_id) VALUES (${id}, ${c.var.member.workspaceId}, ${input.name}, ${input.companyName || null}, ${input.email || null}, ${input.phone || null}, ${input.notes || null}, ${address?.id ?? null})`,
    ...(address?.statements ?? []),
    audit(c, 'customer.created', 'customer', id),
  ] };
}

const customers = new Hono<Env>();
customers.use('*', requireManager);

customers.get('/', async c => {
  const db = drizzle(c.env.DB);
  const { page, pageSize, limit } = pageOf(c, 25);
  const q = (c.req.query('q') ?? '').trim().slice(0, 100);
  const where = sql`c.workspace_id = ${c.var.member.workspaceId} AND c.archived_at IS NULL${q ? sql` AND ${contains(['c.name', 'c.company_name', 'c.email', 'c.phone', 'a.address_line'], q)}` : sql``}`;
  const from = sql`FROM customers c LEFT JOIN customer_addresses a ON a.workspace_id = c.workspace_id AND a.id = c.primary_address_id WHERE ${where}`;
  const [items, count] = await Promise.all([
    db.all<CustomerRow>(sql`SELECT c.id, c.name, c.company_name, c.email, c.phone, a.address_line || COALESCE(', ' || a.city, '') AS address, ${isSample('c.id')} AS sample,
      (SELECT COUNT(*) FROM jobs j WHERE j.workspace_id = c.workspace_id AND j.customer_id = c.id) AS jobs ${from} ORDER BY c.name COLLATE NOCASE, c.id ${limit}`),
    db.get<{ n: number }>(sql`SELECT COUNT(*) AS n ${from}`),
  ]);
  return c.json<Page<CustomerRow>>({ items, total: count.n, page, pageSize });
});

customers.post('/', async c => {
  const { id, statements } = await newCustomer(c, await readBody(c, customerSchema));
  await batch(c.env.DB, statements);
  return c.json({ id }, 201);
});

const find = (c: Context<Env>) => drizzle(c.env.DB).get<CustomerDetail['customer'] | undefined>(sql`SELECT id, name, company_name, email, phone, notes, primary_address_id, created_at, updated_at, ${isSample('id')} AS sample
  FROM customers WHERE workspace_id = ${c.var.member.workspaceId} AND id = ${c.req.param('customerId')} AND archived_at IS NULL`);

customers.get('/:customerId', async c => {
  const db = drizzle(c.env.DB);
  const customer = await find(c) ?? fail(404, 'Customer not found');
  const [addresses, jobs] = await Promise.all([
    db.all<SavedAddress>(sql`SELECT id, address_line, city, region, postal_code FROM customer_addresses WHERE workspace_id = ${c.var.member.workspaceId} AND customer_id = ${customer.id} ORDER BY rowid`),
    jobRows(db, c.var.member, sql`j.customer_id = ${customer.id}`, sql`ORDER BY COALESCE(j.scheduled_start, j.created_at) DESC LIMIT 100`),
  ]);
  return c.json<CustomerDetail>({ customer, addresses, jobs });
});

customers.put('/:customerId', async c => {
  const input = await readBody(c, customerSchema.extend({ updatedAt: z.string().nullable().optional() }));
  const customer = await find(c) ?? fail(404, 'Customer not found');
  const stale = () => fail(409, 'Someone else changed this customer. Reload the page, then make your change again.');
  const seen = input.updatedAt === undefined ? customer.updated_at : input.updatedAt;
  if (customer.updated_at !== seen) stale();
  const address = input.address && await useAddress(c, customer.id, input.address);
  await batch(c.env.DB, [
    ...(address?.statements ?? []),
    sql`UPDATE customers SET name = CASE WHEN updated_at IS ${seen} THEN ${input.name} END, company_name = ${input.companyName || null}, email = ${input.email || null}, phone = ${input.phone || null}, notes = ${input.notes || null},
      primary_address_id = ${address?.id ?? null}, updated_at = ${new Date().toISOString()} WHERE workspace_id = ${c.var.member.workspaceId} AND id = ${customer.id}`,
    audit(c, 'customer.updated', 'customer', customer.id),
  ]).catch(error => { if (String(error).includes('customers.name')) stale(); throw error; }); // saved by someone else since the check above
  return c.json({ id: customer.id });
});
export default customers;
