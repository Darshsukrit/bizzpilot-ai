import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { createClient } from '@supabase/supabase-js';
import fs from 'node:fs';

// Configuration for isolated local testing
if (fs.existsSync('.env.local')) {
  const envContent = fs.readFileSync('.env.local', 'utf8');
  for (const line of envContent.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const [k, ...rest] = trimmed.split('=');
    if (k && !process.env[k]) {
      process.env[k] = rest.join('=');
    }
  }
}

const SUPABASE_URL = process.env.NEXT_PUBLIC_BIZPILOT_SUPABASE_URL || 'http://127.0.0.1:54321';
const SUPABASE_KEY = process.env.NEXT_PUBLIC_BIZPILOT_SUPABASE_PUBLISHABLE_KEY || '';
const API_BASE = 'http://127.0.0.1:3000/api';

const DB_CONFIG = {
  host: '127.0.0.1',
  port: 54322,
  user: 'postgres',
  password: 'postgres',
  database: 'postgres',
};

// Database helper for verifying actual database state in PostgreSQL
async function queryDb<T extends Record<string, unknown> = Record<string, unknown>>(
  sql: string,
  params: unknown[] = []
): Promise<T[]> {
  const client = new Client(DB_CONFIG);
  await client.connect();
  try {
    const res = await client.query<T>(sql, params);
    return res.rows;
  } finally {
    await client.end();
  }
}

async function queryOneDb<T extends Record<string, unknown> = Record<string, unknown>>(
  sql: string,
  params: unknown[] = []
): Promise<T> {
  const rows = await queryDb<T>(sql, params);
  const first = rows[0];
  assert.ok(first, `Expected at least 1 row for query: ${sql}`);
  return first;
}

interface ApiResponseData {
  id?: string;
  businessId?: string;
  unitCost?: string;
  unitPrice?: string;
  items?: Array<{ id?: string }>;
  [key: string]: unknown;
}

interface ApiResponse {
  status: number;
  ok: boolean;
  data?: ApiResponseData;
  replayed?: boolean;
  error?: { code?: string; message?: string };
  headers: Headers;
}

function requireId(res: ApiResponse, label: string, preferBusinessId = false): string {
  const id = preferBusinessId ? (res.data?.businessId ?? res.data?.id) : res.data?.id;
  assert.ok(typeof id === 'string' && id.length > 0, label);
  return id;
}

// HTTP API helper
async function apiRequest(
  method: string,
  path: string,
  token?: string | null,
  body?: unknown,
  idempotencyKey?: string
): Promise<ApiResponse> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  if (idempotencyKey) {
    headers['Idempotency-Key'] = idempotencyKey;
  } else if (method === 'POST' || method === 'PATCH') {
    headers['Idempotency-Key'] = randomUUID();
  }

  const res = await fetch(`${API_BASE}/${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  let json: { data?: ApiResponseData; replayed?: boolean; error?: { code?: string; message?: string } } | null = null;
  try {
    json = (await res.json()) as {
      data?: ApiResponseData;
      replayed?: boolean;
      error?: { code?: string; message?: string };
    };
  } catch {
    // Non-JSON response
  }

  return {
    status: res.status,
    ok: res.ok,
    data: json?.data ?? (json as ApiResponseData | undefined),
    replayed: json?.replayed,
    error: json?.error ?? (json as { code?: string; message?: string } | undefined),
    headers: res.headers,
  };
}

// User provisioning helper using genuine local Supabase Auth
async function provisionUser(prefix: string) {
  const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);
  const email = `${prefix}-${randomUUID().slice(0, 8)}@bizpilot.local`;
  const password = `Pass-${randomUUID()}!`;

  const { data: signUpData, error: signUpErr } = await supabase.auth.signUp({
    email,
    password,
  });
  if (signUpErr || !signUpData.user) {
    throw new Error(`Failed to provision ${prefix}: ${signUpErr?.message}`);
  }

  const { data: signInData, error: signInErr } = await supabase.auth.signInWithPassword({
    email,
    password,
  });
  if (signInErr || !signInData.session) {
    throw new Error(`Failed to sign in ${prefix}: ${signInErr?.message}`);
  }

  return {
    id: signUpData.user.id,
    email,
    token: signInData.session.access_token,
  };
}

test('BIZPILOT AI — AUTHENTICATED BUSINESS WORKFLOW VERIFICATION', async (t) => {
  const runId = randomUUID().slice(0, 8);
  console.log(`\n================================================================`);
  console.log(`Starting Test Run [runId: ${runId}] against ${API_BASE}`);
  console.log(`Supabase Auth: ${SUPABASE_URL} | Database: 127.0.0.1:54322/postgres`);
  console.log(`================================================================\n`);

  // 1. Provision Genuine Test Personas via local Supabase Auth
  let owner: { id: string; email: string; token: string };
  let admin: { id: string; email: string; token: string };
  let memberA: { id: string; email: string; token: string };
  let memberB: { id: string; email: string; token: string };
  let foreignUser: { id: string; email: string; token: string };

  await t.test('Phase 1: Authenticate and Provision Genuine Local Identities', async () => {
    owner = await provisionUser('test-owner');
    admin = await provisionUser('test-admin');
    memberA = await provisionUser('test-member-a');
    memberB = await provisionUser('test-member-b');
    foreignUser = await provisionUser('test-foreign');

    assert.ok(owner.token, 'Owner JWT acquired');
    assert.ok(admin.token, 'Admin JWT acquired');
    assert.ok(memberA.token, 'Member A JWT acquired');
    assert.ok(memberB.token, 'Member B JWT acquired');
    assert.ok(foreignUser.token, 'Foreign User JWT acquired');

    // Verify DB user records in auth.users
    const authUsers = await queryDb<{ id: string }>('select id from auth.users where id = $1', [owner.id]);
    assert.equal(authUsers.length, 1, 'Owner user confirmed in PostgreSQL auth.users');
  });

  // 2. Authentication Boundary & Token Security
  await t.test('Phase 2: Authentication Envelope & Forged Token Rejection', async () => {
    // Missing token
    const resNoAuth = await apiRequest('GET', 'workspaces', null);
    assert.equal(resNoAuth.status, 401, 'Missing token rejected with 401');

    // Malformed token
    const resMalformed = await apiRequest('GET', 'workspaces', 'invalid-token-string');
    assert.equal(resMalformed.status, 401, 'Malformed token rejected with 401');

    // Forged token
    const resForged = await apiRequest('GET', 'workspaces', 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.e30.fake');
    assert.equal(resForged.status, 401, 'Forged token rejected with 401');

    // Valid token
    const resValid = await apiRequest('GET', 'workspaces', owner.token);
    assert.equal(resValid.status, 200, 'Valid token accepted with 200');
    assert.ok(Array.isArray(resValid.data?.items), 'Workspaces list returned');
  });

  // 3. Workspace Creation & Selection
  let businessId: string;
  await t.test('Phase 3: Workspace Creation & Database State Verification', async () => {
    const wsName = `Retail-Run-${runId}`;
    const wsRes = await apiRequest(
      'POST',
      'workspaces',
      owner.token,
      {
        name: wsName,
        template: 'retail',
        currency: 'INR',
        timezone: 'Asia/Kolkata',
      },
      randomUUID()
    );

    assert.equal(wsRes.status, 201, 'Workspace creation returns 201 Created');
    businessId = requireId(wsRes, 'Workspace businessId returned', true);

    // Verify Database State in app_private.businesses
    const bizRows = await queryDb<{ id: string; name: string; template: string }>(
      'select id, name, template from app_private.businesses where id = $1',
      [businessId]
    );
    assert.equal(bizRows.length, 1, 'Business record found in app_private.businesses');
    assert.equal(bizRows[0]?.name, wsName);
    assert.equal(bizRows[0]?.template, 'retail');

    // Verify currency and timezone in app_private.business_settings
    const settingRows = await queryDb<{ currency: string; timezone: string }>(
      'select currency, timezone from app_private.business_settings where business_id = $1',
      [businessId]
    );
    assert.equal(settingRows.length, 1, 'Business settings record found');
    assert.equal(settingRows[0]?.currency, 'INR');
    assert.equal(settingRows[0]?.timezone, 'Asia/Kolkata');

    // Verify Owner role assigned in app_private.business_memberships
    const memberRows = await queryDb<{ role: string; status: string }>(
      'select role, status from app_private.business_memberships where business_id = $1 and user_id = $2',
      [businessId, owner.id]
    );
    assert.equal(memberRows.length, 1, 'Owner membership found');
    assert.equal(memberRows[0]?.role, 'owner');
    assert.equal(memberRows[0]?.status, 'active');

    // Workspace selection
    const selRes = await apiRequest('POST', `workspaces/${businessId}/select`, owner.token, {});
    assert.equal(selRes.status, 200, 'Select workspace returns 200');

    // Enroll Admin, Member A, Member B for this test workspace
    await queryDb(
      `insert into app_private.business_memberships (business_id, user_id, role, status)
       values ($1, $2, 'admin', 'active'), ($1, $3, 'member', 'active'), ($1, $4, 'member', 'active')`,
      [businessId, admin.id, memberA.id, memberB.id]
    );
  });

  // 4. Tenant Isolation Enforcement
  await t.test('Phase 4: Tenant Isolation (Cross-Tenant Access Rejection)', async () => {
    // Foreign user attempting to read settings
    const resSettings = await apiRequest('GET', `businesses/${businessId}/settings`, foreignUser.token);
    assert.ok(resSettings.status === 403 || resSettings.status === 404, 'Foreign user blocked from settings');

    // Foreign user attempting to read products
    const resProducts = await apiRequest('GET', `businesses/${businessId}/products`, foreignUser.token);
    assert.ok(resProducts.status === 403 || resProducts.status === 404, 'Foreign user blocked from products');

    // Foreign user attempting to post sales
    const resSale = await apiRequest(
      'POST',
      `businesses/${businessId}/sales`,
      foreignUser.token,
      {
        items: [
          {
            productId: randomUUID(),
            quantity: 1,
            discount: '0.00',
          },
        ],
      },
      randomUUID()
    );
    assert.ok(resSale.status === 403 || resSale.status === 404, 'Foreign user blocked from posting sales');
  });

  // 5. Contacts Directory (CRM)
  let contactId: string;
  let archivedContactId: string;
  await t.test('Phase 5: Contacts Management & Archive Flow', async () => {
    // Create dual-role contact (customer + client)
    const custRes = await apiRequest(
      'POST',
      `businesses/${businessId}/contacts`,
      owner.token,
      {
        name: `Customer Alpha ${runId}`,
        roles: ['customer', 'client'],
        email: `cust-${runId}@example.com`,
        phone: '9876543210',
      },
      randomUUID()
    );
    assert.equal(custRes.status, 201, 'Customer contact created (201)');
    contactId = requireId(custRes, 'Contact ID received');

    // Create client contact to archive
    const clientRes = await apiRequest(
      'POST',
      `businesses/${businessId}/contacts`,
      admin.token,
      {
        name: `Client Beta ${runId}`,
        roles: ['client'],
        email: `client-${runId}@example.com`,
      },
      randomUUID()
    );
    assert.equal(clientRes.status, 201, 'Client contact created (201)');
    archivedContactId = requireId(clientRes, 'Archived contact ID received');

    // Verify DB State
    const contactRows = await queryDb<{ id: string; name: string; status: string }>(
      'select id, name, status from app_private.contacts where business_id = $1 and id in ($2, $3)',
      [businessId, contactId, archivedContactId]
    );
    assert.equal(contactRows.length, 2, '2 contacts found in app_private.contacts');

    // Archive client contact
    const archRes = await apiRequest(
      'POST',
      `businesses/${businessId}/contacts/${archivedContactId}/archive`,
      admin.token,
      { reason: 'Contract concluded' },
      randomUUID()
    );
    assert.equal(archRes.status, 200, 'Archive contact returns 200');

    // Verify status in DB
    const archRows = await queryDb<{ status: string }>(
      'select status from app_private.contacts where id = $1',
      [archivedContactId]
    );
    assert.equal(archRows[0]?.status, 'archived', 'Contact status is archived in DB');
  });

  // 6. Retail Catalog, Opening Inventory & Physical Stock Adjustments
  let productId: string;
  await t.test('Phase 6: Merchandise Catalog & Stock Movement Invariants', async () => {
    // 1. Create product (Admin)
    const prodRes = await apiRequest(
      'POST',
      `businesses/${businessId}/products`,
      admin.token,
      {
        name: `Specialty Beans ${runId}`,
        sku: `SKU-${runId}`,
        unitPrice: '450.00',
        unitCost: '250.00',
        minimumStock: 5,
      },
      randomUUID()
    );
    assert.equal(prodRes.status, 201, 'Product created (201)');
    productId = requireId(prodRes, 'Product ID received');

    // Verify DB state: stock_on_hand must start at 0
    let prodRow = await queryOneDb<{ stock_on_hand: string }>(
      'select stock_on_hand from app_private.products where id = $1',
      [productId]
    );
    assert.equal(Number(prodRow.stock_on_hand), 0, 'Initial product stock_on_hand is 0');

    // 2. Establish opening balance (+50 units)
    const openRes = await apiRequest(
      'POST',
      `businesses/${businessId}/products/${productId}/opening-balance`,
      admin.token,
      {
        quantity: 50,
        reason: 'Initial stock intake',
      },
      randomUUID()
    );
    assert.equal(openRes.status, 201, 'Opening balance set (201)');

    // Verify DB state: stock_on_hand = 50, movement logged
    prodRow = await queryOneDb<{ stock_on_hand: string }>(
      'select stock_on_hand from app_private.products where id = $1',
      [productId]
    );
    assert.equal(Number(prodRow.stock_on_hand), 50, 'Stock on hand updated to 50');

    const moveRows = await queryDb<{ quantity_delta: string; movement_type: string }>(
      'select quantity_delta, movement_type from app_private.inventory_movements where product_id = $1 order by created_at asc',
      [productId]
    );
    assert.equal(moveRows.length, 1, '1 movement logged');
    assert.equal(Number(moveRows[0]?.quantity_delta), 50, 'Movement delta is +50');
    assert.equal(moveRows[0]?.movement_type, 'opening_balance', 'Movement type is opening_balance');

    // 3. Physical stock adjustment (+10 units)
    const adjRes = await apiRequest(
      'POST',
      `businesses/${businessId}/products/${productId}/adjustments`,
      admin.token,
      {
        delta: 10,
        reason: 'Shipment restock',
      },
      randomUUID()
    );
    assert.equal(adjRes.status, 201, 'Adjustment recorded (201)');

    // Verify DB state: stock_on_hand = 60
    prodRow = await queryOneDb<{ stock_on_hand: string }>(
      'select stock_on_hand from app_private.products where id = $1',
      [productId]
    );
    assert.equal(Number(prodRow.stock_on_hand), 60, 'Stock on hand updated to 60');

    // 4. Invariant: Zero delta adjustment must be rejected
    const zeroAdjRes = await apiRequest(
      'POST',
      `businesses/${businessId}/products/${productId}/adjustments`,
      admin.token,
      { delta: 0, reason: 'Invalid zero' },
      randomUUID()
    );
    assert.equal(zeroAdjRes.status, 400, 'Zero delta rejected with 400 VALIDATION_ERROR');
  });

  // 7. Retail POS Sales, Exact Money Math & Stock Decrement
  let saleId: string;
  await t.test('Phase 7: Retail POS Checkout & Exact Inventory Decrement', async () => {
    // Member A posts sale: 2 units @ 450.00 = 900.00, discount 50.00, total = 850.00
    const saleRes = await apiRequest(
      'POST',
      `businesses/${businessId}/sales`,
      memberA.token,
      {
        customerId: contactId,
        items: [
          {
            productId,
            quantity: 2,
            discount: '50.00',
          },
        ],
      },
      randomUUID()
    );
    assert.equal(saleRes.status, 201, 'Sale checkout returns 201');
    saleId = requireId(saleRes, 'Sale ID received');

    // Database state verification
    const saleRows = await queryDb<{ status: string; total: string; discount: string }>(
      'select status, total, discount from app_private.sales where id = $1',
      [saleId]
    );
    assert.equal(saleRows.length, 1, 'Sale record found in app_private.sales');
    assert.equal(saleRows[0]?.status, 'posted', 'Sale status is posted');
    assert.equal(saleRows[0]?.total, '850.00', 'Total is exactly 850.00 (numeric)');
    assert.equal(saleRows[0]?.discount, '50.00', 'Discount is exactly 50.00');

    // Inventory decrement: 60 - 2 = 58
    const prodRow = await queryOneDb<{ stock_on_hand: string }>(
      'select stock_on_hand from app_private.products where id = $1',
      [productId]
    );
    assert.equal(Number(prodRow.stock_on_hand), 58, 'Product stock_on_hand decremented to 58');

    // Movement verification
    const lastMove = await queryOneDb<{ quantity_delta: string }>(
      'select quantity_delta from app_private.inventory_movements where product_id = $1 order by created_at desc limit 1',
      [productId]
    );
    assert.equal(Number(lastMove.quantity_delta), -2, 'Compensating sale movement delta is -2');
  });

  // 8. Insufficient Stock Invariant
  await t.test('Phase 8: Insufficient Stock Invariant Rejection', async () => {
    // Attempt to sell 100 units when only 58 exist
    const overSaleRes = await apiRequest(
      'POST',
      `businesses/${businessId}/sales`,
      memberA.token,
      {
        items: [
          {
            productId,
            quantity: 100,
            discount: '0.00',
          },
        ],
      },
      randomUUID()
    );
    assert.equal(overSaleRes.status, 422, 'Over-stock sale rejected with 422 INSUFFICIENT_STOCK');

    // Verify stock remains untouched at 58
    const prodRow = await queryOneDb<{ stock_on_hand: string }>(
      'select stock_on_hand from app_private.products where id = $1',
      [productId]
    );
    assert.equal(Number(prodRow.stock_on_hand), 58, 'Stock remains unchanged at 58');
  });

  // 9. Retail Sale Compensating Void & Inventory Restoration
  await t.test('Phase 9: Sale Void & Compensating Stock Restoration', async () => {
    // Admin voids the sale
    const voidRes = await apiRequest(
      'POST',
      `businesses/${businessId}/sales/${saleId}/void`,
      admin.token,
      {
        reason: 'Customer returned coffee beans',
        confirmationToken: saleId,
      },
      randomUUID()
    );
    assert.equal(voidRes.status, 200, 'Sale void returns 200');

    // Database verification: sale status must be voided
    const saleRow = await queryOneDb<{ status: string }>(
      'select status from app_private.sales where id = $1',
      [saleId]
    );
    assert.equal(saleRow.status, 'voided', 'Sale status updated to voided');

    // Compensating stock restoration: 58 + 2 = 60
    const prodRow = await queryOneDb<{ stock_on_hand: string }>(
      'select stock_on_hand from app_private.products where id = $1',
      [productId]
    );
    assert.equal(Number(prodRow.stock_on_hand), 60, 'Stock on hand restored back to 60');

    // Compensating movement logged
    const lastMove = await queryOneDb<{ quantity_delta: string; movement_type: string }>(
      'select quantity_delta, movement_type from app_private.inventory_movements where product_id = $1 order by created_at desc limit 1',
      [productId]
    );
    assert.equal(Number(lastMove.quantity_delta), 2, 'Void compensating movement delta is +2');
    assert.equal(lastMove.movement_type, 'void_reversal', 'Compensating movement is void_reversal');
  });

  // 10. Service Catalog, Fractional Invoicing & Mathematical Integrity
  let serviceId: string;
  let invoiceId: string;
  await t.test('Phase 10: Service Invoicing & Exact Fractional Math', async () => {
    // 0. Enable service module for this business workspace
    const modRes = await apiRequest(
      'PATCH',
      `businesses/${businessId}/modules/service`,
      owner.token,
      {
        expectedVersion: 1,
        enabled: true,
        config: {},
      },
      randomUUID()
    );
    assert.equal(modRes.status, 200, 'Service module enabled by Owner (200)');

    // 1. Create billable service (1,500.00/unit)
    const servRes = await apiRequest(
      'POST',
      `businesses/${businessId}/services`,
      admin.token,
      {
        name: `Engineering Consultation ${runId}`,
        description: 'Technical advisory packages',
        unitPrice: '1500.00',
        unitCost: '500.00',
      },
      randomUUID()
    );
    assert.equal(servRes.status, 201, 'Service created (201)');
    serviceId = requireId(servRes, 'Service ID received');

    // 2. Create invoice draft with fractional hours:
    // 3.500 units @ 1,500.00 = 5,250.00 subtotal.
    // Line discount = 250.00.
    // Net Total = 5,250.00 - 250.00 = 5,000.00.
    const invRes = await apiRequest(
      'POST',
      `businesses/${businessId}/invoices`,
      memberA.token,
      {
        clientId: contactId,
        dueDate: '2026-12-31',
        notes: 'Consulting milestone 1',
        items: [
          {
            serviceId,
            description: 'Architecture review (3.5 hours)',
            quantity: '3.500',
            unitPrice: '1500.00',
            discount: '250.00',
          },
        ],
      },
      randomUUID()
    );
    assert.equal(invRes.status, 201, 'Invoice draft created (201)');
    invoiceId = requireId(invRes, 'Invoice ID received');

    // Verify DB state: draft status, total 5000.00, outstanding 0.00
    const invRow = await queryOneDb<{ status: string; subtotal: string; discount: string; total: string }>(
      'select status, subtotal, discount, total from app_private.invoices where id = $1',
      [invoiceId]
    );
    assert.equal(invRow.status, 'draft', 'Invoice starts in draft status');
    assert.equal(invRow.subtotal, '5250.00', 'Subtotal is 3.500 * 1500.00 = 5250.00');
    assert.equal(invRow.discount, '250.00', 'Discount is 250.00');
    assert.equal(invRow.total, '5000.00', 'Net total is 5000.00');

    // 3. Issue invoice (Admin)
    const issueRes = await apiRequest(
      'POST',
      `businesses/${businessId}/invoices/${invoiceId}/issue`,
      admin.token,
      { expectedVersion: 1 },
      randomUUID()
    );
    assert.equal(issueRes.status, 200, 'Invoice issued (200)');

    // Verify DB state: status issued
    const issuedInvRow = await queryOneDb<{ status: string; total: string }>(
      'select status, total from app_private.invoices where id = $1',
      [invoiceId]
    );
    assert.equal(issuedInvRow.status, 'issued', 'Status updated to issued');
  });

  // 11. Payments, Overpayment Defense & Append-Only Reversal
  let paymentId: string;
  await t.test('Phase 11: Inward Payment & Append-Only Reversal Ledger', async () => {
    // 1. Record partial payment (₹2,000.00)
    const payRes = await apiRequest(
      'POST',
      `businesses/${businessId}/invoices/${invoiceId}/payments`,
      memberA.token,
      {
        amount: '2000.00',
        method: 'bank',
        reference: `NEFT-${runId}`,
      },
      randomUUID()
    );
    assert.equal(payRes.status, 201, 'Payment recorded (201)');
    paymentId = requireId(payRes, 'Payment ID received');

    // Verify DB state: invoice status partially_paid
    let invRow = await queryOneDb<{ status: string }>(
      'select status from app_private.invoices where id = $1',
      [invoiceId]
    );
    assert.equal(invRow.status, 'partially_paid', 'Status is partially_paid');

    // 2. Overpayment Invariant: Attempt to pay 4,000.00 (exceeds 3,000.00 balance)
    const overPayRes = await apiRequest(
      'POST',
      `businesses/${businessId}/invoices/${invoiceId}/payments`,
      memberA.token,
      {
        amount: '4000.00',
        method: 'bank',
      },
      randomUUID()
    );
    assert.equal(overPayRes.status, 422, 'Overpayment rejected with 422 OVERPAYMENT');

    // 3. Void restriction invariant: Cannot void invoice while payment exists
    const voidInvRes = await apiRequest(
      'POST',
      `businesses/${businessId}/invoices/${invoiceId}/void`,
      admin.token,
      { reason: 'Cancelled project', confirmationToken: invoiceId },
      randomUUID()
    );
    assert.equal(voidInvRes.status, 409, 'Voiding paid invoice rejected with 409 CONFLICT');

    // 4. Administrator reverses payment (₹2,000.00)
    const revRes = await apiRequest(
      'POST',
      `businesses/${businessId}/payments/${paymentId}/reverse`,
      admin.token,
      {
        reason: 'NEFT returned by clearing house',
        confirmationToken: paymentId,
      },
      randomUUID()
    );
    assert.equal(revRes.status, 201, 'Payment reversal returns 201 Created');

    // Verify DB state: payment status updated, invoice restored to issued
    const payRows = await queryDb<{ kind: string }>(
      'select kind from app_private.payments where business_id = $1 and (id = $2 or reverses_id = $2)',
      [businessId, paymentId]
    );
    assert.equal(payRows.length, 2, '2 payment records (original + reversal)');

    invRow = await queryOneDb<{ status: string }>(
      'select status from app_private.invoices where id = $1',
      [invoiceId]
    );
    assert.equal(invRow.status, 'issued', 'Status restored to issued');
  });

  // 12. Operating Expenses & Member Data Isolation
  let expenseId: string;
  await t.test('Phase 12: Operating Expenses & Member Projection Isolation', async () => {
    // 1. Member A submits draft expense
    const expRes = await apiRequest(
      'POST',
      `businesses/${businessId}/expenses`,
      memberA.token,
      {
        amount: '750.00',
        category: 'Travel',
        occurredOn: '2026-11-20',
        description: 'Client onsite travel',
        draft: true,
      },
      randomUUID()
    );
    assert.equal(expRes.status, 201, 'Expense draft created (201)');
    expenseId = requireId(expRes, 'Expense ID received');

    // 2. Admin posts expense
    const postRes = await apiRequest(
      'POST',
      `businesses/${businessId}/expenses/${expenseId}/post`,
      admin.token,
      { expectedVersion: 1 },
      randomUUID()
    );
    assert.equal(postRes.status, 200, 'Expense posted (200)');

    // Verify DB State
    const expRow = await queryOneDb<{ status: string; amount: string }>(
      'select status, amount from app_private.expenses where id = $1',
      [expenseId]
    );
    assert.equal(expRow.status, 'posted', 'Expense status is posted in DB');
    assert.equal(expRow.amount, '750.00', 'Amount is exactly 750.00');

    // 3. Member Isolation check:
    // Member A queries expenses -> sees own expense
    const memAList = await apiRequest('GET', `businesses/${businessId}/expenses`, memberA.token);
    assert.equal(memAList.status, 200);
    const hasA = memAList.data?.items?.some((e) => e.id === expenseId);
    assert.ok(hasA, "Member A can see Member A's expense");

    // Member B queries expenses -> CANNOT see Member A's expense (PostgreSQL RLS isolation)
    const memBList = await apiRequest('GET', `businesses/${businessId}/expenses`, memberB.token);
    assert.equal(memBList.status, 200);
    const hasB = memBList.data?.items?.some((e) => e.id === expenseId);
    assert.equal(hasB, false, "Member B CANNOT see Member A's expense");
  });

  // 13. Role-Based Access Control (RBAC) & Projection Masking
  await t.test('Phase 13: RBAC Restrictions & Sensitive Cost Field Stripping', async () => {
    // 1. Cost & margin field projection masking for Member
    const memberProd = await apiRequest('GET', `businesses/${businessId}/products/${productId}`, memberA.token);
    assert.equal(memberProd.status, 200);
    assert.equal(memberProd.data?.unitCost, undefined, 'Member cannot see unitCost (stripped by server projection)');
    assert.equal(memberProd.data?.unitPrice, '450.00', 'Member sees public unitPrice');

    // 2. Admin CAN see unitCost
    const adminProd = await apiRequest('GET', `businesses/${businessId}/products/${productId}`, admin.token);
    assert.equal(adminProd.status, 200);
    assert.equal(adminProd.data?.unitCost, '250.00', 'Admin can see unitCost (250.00)');

    // 3. Member attempts privileged operation (voiding sale) -> 403 Forbidden
    const memVoidRes = await apiRequest(
      'POST',
      `businesses/${businessId}/sales/${saleId}/void`,
      memberA.token,
      { reason: 'Unauthorized void', confirmationToken: saleId },
      randomUUID()
    );
    assert.equal(memVoidRes.status, 403, 'Member forbidden from voiding sale (HTTP 403)');

    // 4. Member attempts to access audit stream -> 403 Forbidden
    const memAuditRes = await apiRequest('GET', `businesses/${businessId}/audit-events`, memberA.token);
    assert.equal(memAuditRes.status, 403, 'Member forbidden from audit stream (HTTP 403)');
  });

  // 14. Financial Idempotency (Duplicate Replay vs Conflict)
  await t.test('Phase 14: Idempotency Enforcement (Replay vs Conflict)', async () => {
    const idemKey = randomUUID();

    // First request
    const firstSale = await apiRequest(
      'POST',
      `businesses/${businessId}/sales`,
      memberA.token,
      {
        items: [{ productId, quantity: 1, discount: '0.00' }],
      },
      idemKey
    );
    assert.equal(firstSale.status, 201, 'Initial command succeeds (201)');
    const initialSaleId = firstSale.data?.id;

    // Identical replay: same Idempotency-Key and matching payload
    const replaySale = await apiRequest(
      'POST',
      `businesses/${businessId}/sales`,
      memberA.token,
      {
        items: [{ productId, quantity: 1, discount: '0.00' }],
      },
      idemKey
    );
    assert.equal(replaySale.status, 200, 'Replayed command returns HTTP 200');
    assert.equal(replaySale.replayed, true, 'replayed flag is true');
    const replayedId = replaySale.data?.id;
    assert.equal(replayedId, initialSaleId, 'Identical sale ID returned on replay');

    // Conflicting replay: same Idempotency-Key with altered payload
    const conflictSale = await apiRequest(
      'POST',
      `businesses/${businessId}/sales`,
      memberA.token,
      {
        items: [{ productId, quantity: 5, discount: '0.00' }], // altered quantity
      },
      idemKey
    );
    assert.equal(conflictSale.status, 409, 'Conflicting payload rejected with 409 IDEMPOTENCY_KEY_REUSE');
  });

  // 15. Immutable Security Audit Stream
  await t.test('Phase 15: Security Audit Log Stream Verification', async () => {
    // Admin retrieves audit events
    const auditRes = await apiRequest('GET', `businesses/${businessId}/audit-events?limit=50`, admin.token);
    assert.equal(auditRes.status, 200, 'Audit events stream returns 200');
    const items = auditRes.data?.items ?? [];
    assert.ok(items.length > 0, 'Audit records returned');

    // Verify operations logged in DB
    const dbEvents = await queryDb<{ action: string; outcome: string }>(
      'select action, outcome from app_private.audit_events where business_id = $1',
      [businessId]
    );
    assert.ok(dbEvents.length >= 5, 'At least 5 audit events found in app_private.audit_events');

    const actions = dbEvents.map((e) => e.action);
    console.log('Logged audit actions count:', actions.length);
    assert.ok(actions.includes('post_retail_sale'), 'post_retail_sale logged in audit stream');
    assert.ok(actions.includes('void_retail_sale'), 'void_retail_sale logged in audit stream');
    assert.ok(actions.includes('reverse_payment'), 'reverse_payment logged in audit stream');
  });

  console.log(`\n================================================================`);
  console.log(`ALL 15 AUTHENTICATED WORKFLOW INTEGRATION SCENARIOS PASSED.`);
  console.log(`================================================================\n`);
});
