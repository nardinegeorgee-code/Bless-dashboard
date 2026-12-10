import { db, getUser, HttpError } from './_lib.js';
import { odooConfig, sr } from './_odoo.js';

/* Katamanas, the Hub's assistant (2026-12-10, the user: "add a chat bot so I can ask anything; name him Katamanas").
   Claude (Anthropic API, key ANTHROPIC_API_KEY in Vercel) answers with tools that read the Hub's own pages as the person
   asking: each page is fetched with their own sign-in, so Katamanas sees only what they may see. The Super Admin and the
   CEO also get a read-only Odoo search for anything no page shows. Nothing is ever written to Odoo, Shopify or Meta. */

const TZ = process.env.DASHBOARD_TZ || 'Africa/Cairo';
const MODEL = process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5';
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-flash-latest';
/* Which brain: Claude when ANTHROPIC_API_KEY is set, else Google Gemini (free tier: key from aistudio.google.com, GEMINI_API_KEY). */
const provider = () => (process.env.ANTHROPIC_API_KEY ? 'claude' : process.env.GEMINI_API_KEY ? 'gemini' : '');
const DAILY_CAP = Math.max(10, parseInt(process.env.KATAMANAS_DAILY_LIMIT || '150', 10) || 150);
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

const ODOO_TABS = {
  brief: 'Executive brief: health score, priorities, growth, customers, sales team, margins, cash, supply, statements',
  policy: 'Sales plan & KPIs: monthly targets by channel, salesperson, district; KPIs, pay, distributor/pharmacy slabs (uses month=YYYY-MM)',
  prices: 'Price list: every product, barcode, price, price after each distributor and pharmacy slab, bonus items (uses month)',
  live: 'Live tracker: today and this month for each salesperson against target',
  sales: 'Sales: confirmed orders, order value by customer with salesperson, quotations, invoiced, unpaid, top products, top customers',
  distributors: 'Distributors: each distributor\'s orders and trend', people: 'Salespeople: each salesperson\'s results, targets, distributors',
  plan: 'Targets & plan: suggested and edited targets per salesperson and how to reach them',
  org: 'Channels & teams: sales by channel, manager, team and rep, new clients', visits: 'Visits against target, strike rate, shelf checks, out-of-stock, coaching',
  customers: 'Customers & zones', delivery: 'Delivery & cars: runs, failed deliveries, collections, packing', deals: 'Discount bands, monthly levels, customer bonus',
  quality: 'Cancellations, returns, rejected orders, suspicious GPS', online: 'Online: Shopify, noon, ABC Cargo', app: 'Sales and driver app use',
  gifts: 'Gifts & samples budgets', make: 'Production plan, stocktake, warehouse differences', eta: 'E-invoicing (tax authority) against Odoo',
  suppliers: 'Suppliers: purchases, price changes, what is owed', raw: 'Raw materials stock', packaging: 'Packaging stock', finished: 'Finished goods stock and cover', inventory: 'All stock with value',
  forecast: 'Order forecast: units to order per product (Super Admin, CEO)', growth: 'Growth radar: sales opportunities per salesperson (Super Admin)', review: 'Sales review (Super Admin)',
  profit: 'Cost & profit by product and customer', cash: 'Cash flow: cash in and out, what each distributor paid and owes', in: 'Money in: customer invoices and what is owed', out: 'Money out: supplier bills and payments',
  trial: 'Trial balance', pnl: 'Profit & loss', balance: 'Balance sheet', salaries: 'Salaries (Super Admin)', hr: 'Employees',
};
const SHOP_TABS = ['overview', 'sales', 'profit', 'funnel', 'products', 'together', 'experience', 'retention', 'delivery', 'undelivered'];

/* Odoo search: read only, and never what BLESS marked secret. */
const BLOCK_MODEL = /^(ir\.config_parameter|ir\.attachment|ir\.rule|ir\.model\.access|res\.users\.apikeys.*|auth_.*|bless\.security\..*|bless\.activity\.log|bus\..*|mail\.message|iap\..*|payment\.provider|fetchmail\..*|ir\.mail_server)$/i;
const BLOCK_FIELD = /pass|secret|token|api_?key|apikey|credential|session|signature|totp|otp|oauth|private|_key$|^key$|hash|pin_code|iban|acc_number/i;

const tools = (canOdoo) => [
  {
    name: 'read_page',
    description: 'Read one page of the Bless Team Hub as JSON, exactly as the person asking would see it (their permissions apply). Pages hold the synced data (refreshed daily at 18:00 Cairo). Use from/to for a period; month (YYYY-MM) for policy, prices and plan. Large lists are cut: ask for a narrower period or a more specific page when needed.',
    input_schema: {
      type: 'object',
      properties: {
        source: { type: 'string', enum: ['odoo', 'shopify', 'meta', 'catalog', 'team'], description: 'odoo = an Odoo tab; shopify = Shopify analytics; meta = Meta Ads; catalog = product catalogue; team = Hub users and instructions' },
        tab: { type: 'string', description: 'For odoo: one of ' + Object.keys(ODOO_TABS).join(', ') + '. For shopify: ' + SHOP_TABS.join(', ') + '. For meta: overview or campaigns.' },
        from: { type: 'string', description: 'First day YYYY-MM-DD (default: start of this month)' },
        to: { type: 'string', description: 'Last day YYYY-MM-DD (default: today)' },
        month: { type: 'string', description: 'YYYY-MM, for the Sales plan, Price list and Targets & plan' },
      },
      required: ['source'],
    },
  },
  ...(canOdoo ? [{
    name: 'odoo_search',
    description: 'Read-only search in BLESS\'s Odoo (search_read) for anything the pages do not show: e.g. one customer\'s orders, an invoice, a product\'s stock. Always name the fields you need. Dates in Odoo are UTC. Useful models: sale.order (user_id = salesperson, partner_id, date_order, amount_untaxed, amount_total, state sale/done = confirmed), sale.order.line, account.move (move_type out_invoice, payment_state, amount_residual), res.partner, product.product (default_code, barcode, list_price, qty_available), stock.quant, bless.visit, bless.zone, purchase.order. Secret fields and security models are refused.',
    input_schema: {
      type: 'object',
      properties: {
        model: { type: 'string' },
        domain: { type: 'string', description: 'Odoo domain as JSON text, e.g. [["state","in",["sale","done"]],["partner_id.name","ilike","amawy"]]' },
        fields: { type: 'array', items: { type: 'string' } },
        limit: { type: 'integer', description: 'At most 200 (default 50)' },
        order: { type: 'string', description: 'e.g. "date_order desc"' },
      },
      required: ['model', 'fields'],
    },
  }] : []),
];

/* Keeps a page small enough to read: no pictures, long lists cut with a note. */
function trim(v, depth = 0) {
  if (Array.isArray(v)) { const out = v.slice(0, depth < 2 ? 60 : 25).map((x) => trim(x, depth + 1)); if (v.length > out.length) out.push(`… ${v.length - out.length} more not shown`); return out; }
  if (v && typeof v === 'object') {
    const o = {};
    for (const [k, x] of Object.entries(v)) {
      if (/^(img|image|photo|pic|picture|thumb|avatar|icon|_cachedAt|daily|spark|path|svg)$/i.test(k)) continue;
      if (typeof x === 'string' && (x.startsWith('data:') || x.length > 600)) continue;
      o[k] = trim(x, depth + 1);
    }
    return o;
  }
  return typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 100) / 100 : v;
}
const cap = (s, n = 45000) => (s.length > n ? s.slice(0, n) + '\n… (cut: too long, ask for a narrower period or another page)' : s);

async function readPage(req, inp) {
  const base = 'https://' + (req.headers['x-forwarded-host'] || req.headers.host);
  const t = today(), month = /^\d{4}-\d{2}$/.test(inp.month || '') ? inp.month : '';
  const from = /^\d{4}-\d{2}-\d{2}$/.test(inp.from || '') ? inp.from : (month ? month + '-01' : t.slice(0, 8) + '01');
  const to = /^\d{4}-\d{2}-\d{2}$/.test(inp.to || '') ? inp.to : (month ? new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 0)).toISOString().slice(0, 10) : t);
  const per = `from=${from}&to=${to}`;
  let url;
  if (inp.source === 'odoo') { const tab = ODOO_TABS[inp.tab] ? inp.tab : 'sales'; url = `/api/odoo?tab=${tab}&${per}${month ? '&pm=' + month : ''}`; }
  else if (inp.source === 'shopify') { const tab = SHOP_TABS.includes(inp.tab) ? inp.tab : 'overview'; url = tab === 'overview' ? `/api/shopify?${per}` : `/api/analytics?tab=${tab}&${per}`; }
  else if (inp.source === 'meta') url = `/api/meta?tab=${inp.tab === 'campaigns' ? 'campaigns' : 'overview'}&${per}`;
  else if (inp.source === 'catalog') url = '/api/odoo?catalog=1';
  else if (inp.source === 'team') url = '/api/data';
  else return 'Unknown source.';
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 30000);
  let r; try { r = await fetch(base + url, { headers: { cookie: req.headers.cookie || '', accept: 'application/json' }, signal: ctl.signal }); } catch (e) { return 'That page took too long to answer. Try a shorter period or another page.'; } finally { clearTimeout(timer); }
  let j; try { j = await r.json(); } catch (e) { return `The page answered ${r.status} without data.`; }
  if (!r.ok || j.error) return `Not available: ${j.error || r.status}`;
  if (inp.source === 'team') {
    const users = (j.users || []).map((u) => ({ name: u.username, role: u.role }));
    const ins = (j.instructions || []).slice(0, 60).map((i) => ({ title: i.title, priority: i.priority, due: i.dueAt ? new Date(i.dueAt).toISOString().slice(0, 10) : null, roles: i.roles, created: i.createdAt ? new Date(i.createdAt).toISOString().slice(0, 10) : null }));
    const subs = (j.submissions || []).length;
    return cap(JSON.stringify({ me: j.me && { name: j.me.username, role: j.me.role }, users, instructions: ins, submissions: subs, lastSync: j.sync }));
  }
  return cap(JSON.stringify({ page: url.split('?')[0] + (inp.tab ? ' · ' + inp.tab : ''), period: `${from} to ${to}`, data: trim(j) }));
}

async function odooSearch(inp) {
  const model = String(inp.model || '').trim();
  if (!/^[a-z0-9_.]+$/.test(model) || BLOCK_MODEL.test(model)) return 'That model is not allowed.';
  const fields = (Array.isArray(inp.fields) ? inp.fields : []).map(String).filter((f) => /^[a-z0-9_.]+$/.test(f)).slice(0, 25);
  if (!fields.length) return 'Name the fields you need.';
  const bad = fields.filter((f) => BLOCK_FIELD.test(f));
  if (bad.length) return 'These fields are secret and never read: ' + bad.join(', ');
  const cfg = odooConfig(); if (cfg.missing.length) return 'Odoo is not connected.';
  const limit = Math.max(1, Math.min(200, parseInt(inp.limit, 10) || 50));
  try {
    let domain = inp.domain; if (typeof domain === 'string') { try { domain = JSON.parse(domain || '[]'); } catch (e) { return 'The domain is not valid JSON.'; } }
    const rows = await sr(cfg, model, Array.isArray(domain) ? domain : [], fields, { limit, order: inp.order ? String(inp.order).slice(0, 60) : undefined });
    return cap(JSON.stringify({ model, count: rows.length, limit, rows }), 40000);
  } catch (e) { return 'Odoo refused: ' + String(e.message || e).slice(0, 300); }
}

let ready;
const ensure = () => { if (!ready) { ready = db()`CREATE TABLE IF NOT EXISTS bot_log (id BIGSERIAL PRIMARY KEY, user_id TEXT, at BIGINT, question TEXT, tools INT, input_tokens INT, output_tokens INT, ok BOOLEAN)`; ready.catch(() => { ready = null; }); } return ready; };

function system(me, canOdoo) {
  return `You are Katamanas, the friendly, sharp assistant inside the BLESS Team Hub. BLESS is an Egyptian hair and body care brand (shea, argan, coconut, vitamin E lines, gels, shower gels, satin bonnets and pillowcases) selling through distributors, pharmacies, key accounts, telesales and online (Shopify, noon, Amazon).
Today is ${today()} (Cairo). You are talking to ${me.username} (role: ${me.role}).

How to work:
- Answer from the Hub's data. Use read_page to look things up${canOdoo ? ', and odoo_search when no page shows it' : ''}. Never invent numbers. If the data is not there or not allowed for this person, say so plainly.
- Odoo tabs: ${Object.entries(ODOO_TABS).map(([k, v]) => k + ' = ' + v).join('; ')}.
- Shopify tabs: ${SHOP_TABS.join(', ')}. Meta: overview, campaigns. catalog = products with code, barcode, price. team = Hub users and instructions.
- BLESS rules: sales = confirmed orders before VAT by Cairo order date; salesperson = the order's user_id; Odoo prices include 14% VAT; currency EGP; the week starts Saturday and Friday is off.
- Pages are synced copies refreshed daily at 18:00 Cairo; mention it when freshness matters.
- Reply in the language the person writes in (Arabic or English). Be short and to the point: lead with the answer, then a few bullets or a small table. Use EGP with thousands separators. Explain finance simply.
- You only read. You cannot change Odoo, Shopify, Meta or the Hub; if asked, say which page in the Hub does it.`;
}

async function claude(body) {
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new HttpError(502, 'Katamanas could not think right now: ' + ((j.error && j.error.message) || r.status));
  return j;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function gemini(body) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(GEMINI_MODEL)}:generateContent`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY }, body: JSON.stringify(body),
    });
    const j = await r.json().catch(() => ({}));
    if (r.status === 429 && attempt < 2) { await sleep(attempt ? 20000 : 8000); continue; } // the free tier allows only a few requests a minute
    if (!r.ok) throw new HttpError(502, r.status === 429 ? 'Katamanas is busy (the free Google plan allows only a few questions a minute). Try again in a minute.' : 'Katamanas could not think right now: ' + ((j.error && j.error.message) || r.status));
    return j;
  }
}
/* Gemini's function declarations use the same JSON-schema shapes as the Claude tools above. */
const geminiTools = (canOdoo) => [{ functionDeclarations: tools(canOdoo).map((t) => ({ name: t.name, description: t.description, parameters: t.input_schema })) }];

async function runGemini(req, me, canOdoo, hist, used) {
  const contents = hist.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] }));
  const t0 = Date.now(); let inTok = 0, outTok = 0;
  for (let step = 0; step < 6; step++) {
    const last = Date.now() - t0 > 38000 || step === 5;
    const out = await gemini({ systemInstruction: { parts: [{ text: system(me, canOdoo) }] }, contents, ...(last ? {} : { tools: geminiTools(canOdoo) }), generationConfig: { maxOutputTokens: 2500, temperature: 0.3 } });
    inTok += out.usageMetadata?.promptTokenCount || 0; outTok += out.usageMetadata?.candidatesTokenCount || 0;
    const content = out.candidates?.[0]?.content || { role: 'model', parts: [] };
    const calls = (content.parts || []).filter((p) => p.functionCall);
    if (!calls.length) return { reply: (content.parts || []).filter((p) => p.text && !p.thought).map((p) => p.text).join('\n').trim(), inTok, outTok };
    contents.push(content); // kept as sent, with any thought signatures
    const parts = await Promise.all(calls.map(async (p) => {
      const c = p.functionCall, input = c.args || {};
      used.push(c.name === 'read_page' ? [input.source, input.tab].filter(Boolean).join(' · ') : 'Odoo ' + input.model);
      let text;
      try { text = c.name === 'read_page' ? await readPage(req, input) : c.name === 'odoo_search' && canOdoo ? await odooSearch(input) : 'Unknown tool.'; } catch (e) { text = 'Failed: ' + String(e.message || e).slice(0, 200); }
      return { functionResponse: { name: c.name, response: { result: text } } };
    }));
    contents.push({ role: 'user', parts });
  }
  return { reply: '', inTok, outTok };
}

export async function botApi(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const me = await getUser(req);
  if (!me) throw new HttpError(401, 'Please sign in.');
  if (req.method === 'GET') return res.json({ ready: !!provider(), provider: provider(), model: provider() === 'gemini' ? GEMINI_MODEL : MODEL, odoo: me.role === 'super_admin' || me.role === 'ceo' });
  if (!provider()) return res.json({ reply: 'I am not switched on yet. The Super Admin needs to add a free **GEMINI_API_KEY** (from aistudio.google.com) in Vercel (Project → Settings → Environment Variables) and redeploy. After that, ask me anything!', setup: true });
  await ensure();
  const since = Date.now() - 86400000;
  try { const [{ n }] = await db()`SELECT COUNT(*)::int AS n FROM bot_log WHERE user_id = ${String(me.id)} AND at > ${since}`; if (n >= DAILY_CAP) return res.json({ reply: `You have asked me ${n} questions in the last 24 hours, which is the daily limit. Please try again later.` }); } catch (e) { /* no log yet */ }

  const hist = (Array.isArray(req.body?.messages) ? req.body.messages : []).slice(-16)
    .map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.content || '').slice(0, 6000) })).filter((m) => m.content.trim());
  while (hist.length && hist[0].role !== 'user') hist.shift();
  if (!hist.length || hist[hist.length - 1].role !== 'user') throw new HttpError(400, 'Ask me something.');
  const canOdoo = me.role === 'super_admin' || me.role === 'ceo';
  const messages = hist.map((m) => ({ role: m.role, content: m.content }));
  const t0 = Date.now(), used = [];
  let inTok = 0, outTok = 0, reply = '';
  if (provider() === 'gemini') ({ reply, inTok, outTok } = await runGemini(req, me, canOdoo, hist, used));
  else for (let step = 0; step < 8; step++) {
    const last = Date.now() - t0 > 42000 || step === 7;
    const out = await claude({ model: MODEL, max_tokens: 2000, system: system(me, canOdoo), tools: last ? undefined : tools(canOdoo), messages });
    inTok += out.usage?.input_tokens || 0; outTok += out.usage?.output_tokens || 0;
    const calls = (out.content || []).filter((c) => c.type === 'tool_use');
    if (out.stop_reason !== 'tool_use' || !calls.length) { reply = (out.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('\n').trim(); break; }
    messages.push({ role: 'assistant', content: out.content });
    const results = await Promise.all(calls.map(async (c) => {
      used.push(c.name === 'read_page' ? [c.input.source, c.input.tab].filter(Boolean).join(' · ') : 'Odoo ' + c.input.model);
      let text;
      try { text = c.name === 'read_page' ? await readPage(req, c.input || {}) : c.name === 'odoo_search' && canOdoo ? await odooSearch(c.input || {}) : 'Unknown tool.'; } catch (e) { text = 'Failed: ' + String(e.message || e).slice(0, 200); }
      return { type: 'tool_result', tool_use_id: c.id, content: text };
    }));
    messages.push({ role: 'user', content: results });
  }
  if (!reply) reply = 'Sorry, I could not finish that one. Try asking about a narrower period or one page.';
  db()`INSERT INTO bot_log (user_id, at, question, tools, input_tokens, output_tokens, ok) VALUES (${String(me.id)}, ${Date.now()}, ${hist[hist.length - 1].content.slice(0, 500)}, ${used.length}, ${inTok}, ${outTok}, ${true})`.catch(() => {});
  res.json({ reply, looked: [...new Set(used)] });
}
