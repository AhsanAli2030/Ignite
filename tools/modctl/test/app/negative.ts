/**
 * Negative fixtures for `app:check`: copy the ShopCart spec, plant ONE typical
 * mistake per case, and assert the validator reports it — at the right file and
 * JSON pointer, with a useful message. A clean copy must stay clean.
 *
 *   bun test/app/negative.ts
 */
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { REPO } from '../../src/manifests';
import { planApp } from '../../src/app/pipeline';

type Json = any;
interface Case {
  name: string;
  file: string; // relative to the spec folder
  mutate?: (doc: Json) => void;
  edit?: (text: string) => string; // raw-text mutation (for things JSON.parse would hide)
  add?: Record<string, Json>; // extra files written into the spec folder (e.g. a second workflow file)
  where: RegExp;
  message: RegExp;
  level?: 'error' | 'warning'; // default error
}

const SPEC = join(REPO, 'specs', 'shopcart');
const M = 'shopcart.manifest.json';
const entity = (doc: Json, name: string) => doc.backend.entities.find((e: Json) => e.model === name);
const transition = (doc: Json, action: string) => doc.transitions.find((t: Json) => t.action === action);
const procedure = (doc: Json, name: string) => doc.procedures.find((p: Json) => p.name === name);
const page = (doc: Json, id: string) => doc.frontend.pages.find((p: Json) => p.id === id);
function findBlock(node: Json, type: string): Json {
  if (Array.isArray(node)) for (const x of node) {
    const hit = findBlock(x, type);
    if (hit) return hit;
  }
  else if (node && typeof node === 'object') {
    if (node.type === type) return node;
    for (const v of Object.values(node)) {
      const hit = findBlock(v, type);
      if (hit) return hit;
    }
  }
  return undefined;
}

/** A fragment with a param, for the fixtures below: tells the author why their review came down. */
const withNotice = (d: Json, use: Json) => {
  d.fragments.tellAuthor = { params: { why: { doc: 'the reason, in a sentence' } }, steps: [{ notify: { to: '$row.customer.user', title: 'Your review was unpublished: {@why}' } }] };
  transition(d, 'unpublish').effects.push(use);
};

const cases: Case[] = [
  // ── what compiles but can't work: warned about, and errors under --strict-behaviour ──
  {
    name: 'a total nothing ever writes',
    file: M,
    mutate: (d) => {
      const e = entity(d, 'Product');
      e.fields.lifetimeSalesCents = 'money=0';
      e.system = [...(e.system ?? []), 'lifetimeSalesCents'];
    },
    where: /entities\/\d+\/fields\/lifetimeSalesCents/,
    message: /nothing ever writes/,
    level: 'warning',
  },
  {
    name: 'a date nothing ever stamps',
    file: M,
    mutate: (d) => {
      const e = entity(d, 'Product');
      e.fields.recalledAt = 'datetime?';
      e.system = [...(e.system ?? []), 'recalledAt'];
    },
    where: /entities\/\d+\/fields$/,
    message: /recalledAt.*can never happen/,
    level: 'warning',
  },
  {
    name: 'a customer who can type what they owe',
    file: M,
    mutate: (d) => {
      const e = entity(d, 'Address');
      e.fields.amountPaid = 'money=0';
      e.ui.form = [...(e.ui.form ?? []), 'amountPaid'];
    },
    where: /entities\/\d+\/ui\/form/,
    message: /CUSTOMER can type Address\.amountPaid directly/,
    level: 'warning',
  },
  // ── access and money shapes the 2026-11-27 QA campaign found in generated apps ──
  {
    name: 'a customer may rewrite an order staff are handling',
    file: M,
    mutate: (d) => {
      const e = entity(d, 'Order');
      e.api.update = 'CUSTOMER|SUPPORT|ADMIN';
      e.invariants = (e.invariants ?? []).filter((i: Json) => !JSON.stringify(i).includes('state'));
    },
    where: /entities\/\d+\/api\/update/,
    message: /CUSTOMER can change a Order in any state/,
    level: 'warning',
  },
  {
    name: 'a price a customer types on a record that points at the thing priced',
    file: M,
    mutate: (d) => {
      const e = entity(d, 'Order');
      e.fields.shippingFee = 'money?';
      e.ui.form = [...e.ui.form, 'shippingFee'];
      e.api.update = 'CUSTOMER|SUPPORT|ADMIN';
    },
    where: /entities\/\d+\/ui\/form/,
    message: /CUSTOMER can type Order\.shippingFee/,
    level: 'warning',
  },
  {
    name: 'a form that says who wrote it',
    file: M,
    mutate: (d) => {
      d.backend.entities.push({ model: 'OrderNote', fields: { body: 'text', authorName: 'string' }, api: { list: 'CUSTOMER', detail: 'CUSTOMER', create: 'CUSTOMER' }, ui: { list: ['body'], form: ['body', 'authorName'] } });
    },
    where: /entities\/\d+\/ui\/form/,
    message: /OrderNote\.authorName says who wrote it/,
    level: 'warning',
  },
  {
    name: 'a fixed amount written in pounds, not pence',
    file: M,
    mutate: (d) => { entity(d, 'Product').fields.handlingFee = 'money=75'; },
    where: /entities\/\d+\/fields\/handlingFee/,
    message: /defaults to 75, which is 0\.75/,
    level: 'warning',
  },
  {
    name: 'a record chat the staff who handle the record cannot join',
    file: M,
    mutate: (d) => { d.backend.chat = { records: [{ entity: 'Order', members: ['$row.customer.user'] }] }; },
    where: /backend\/chat\/records\/0/,
    message: /can open a Order but not its chat/,
    level: 'warning',
  },
  {
    name: 'customers read records still in draft',
    file: M,
    mutate: (d) => {
      const e = entity(d, 'Product');
      e.fields.status = { values: ['DRAFT', 'PUBLISHED'], default: 'DRAFT' };
      e.api.list = 'CUSTOMER|@STAFF';
    },
    where: /entities\/\d+\/api\/list/,
    message: /CUSTOMER can read every Product, also those in DRAFT/,
    level: 'warning',
  },
  {
    name: 'staff add a person by picking a sign-in account they cannot list',
    file: M,
    mutate: (d) => {
      const e = entity(d, 'Customer');
      e.api.create = 'SUPPORT|ADMIN';
      e.system = (e.system ?? []).filter((n: string) => n !== 'email' && n !== 'user');
      e.ui.form = [...e.ui.form, 'email', 'user'];
    },
    where: /entities\/\d+\/ui\/form/,
    message: /SUPPORT add a Customer by choosing its sign-in account/,
    level: 'warning',
  },
  {
    name: 'a slot checked by reading, with nothing to stop two people at once',
    file: M,
    mutate: (d) => {
      d.backend.entities.push({
        model: 'Slot',
        fields: { startsAt: 'datetime', endsAt: 'datetime' },
        api: { list: 'ADMIN', detail: 'ADMIN', create: 'ADMIN' },
        hooks: {
          afterWrite: [
            { find: 'Slot', where: { startsAt: { lt: '$row.endsAt' }, endsAt: { gt: '$row.startsAt' }, id: { ne: '$row.id' } }, as: 'clash', require: false },
            { assert: { '$clash': { isNull: true } }, message: 'That time has gone' },
          ],
        },
      });
    },
    where: /entities\/\d+\/hooks/,
    message: /two people at the same moment can both pass/,
    level: 'warning',
  },
  // ── what Prisma can't run: caught here, not as a server error in the running app ──
  {
    name: 'a yes/no field filtered by an empty list',
    file: M,
    mutate: (d) => {
      entity(d, 'Category').publicWhere = { isActive: [] };
    },
    where: /shopcart\.manifest\.json#\/backend\/entities\/\d+\/publicWhere$/,
    message: /Category\.isActive is a yes\/no field: compare it to true or false \(an empty list matches nothing\)/,
  },
  {
    name: 'a range on a choice field (Prisma enums take no ranges)',
    file: M,
    mutate: (d) => {
      entity(d, 'Product').publicWhere = { state: { gt: 'ACTIVE' } };
    },
    where: /shopcart\.manifest\.json#\/backend\/entities\/\d+\/publicWhere$/,
    message: /Product\.state: "gt" doesn't apply to a choice field \(use eq, ne, in, nin, isNull\)/,
  },
  {
    name: 'a role that lands on a page it may not open',
    file: M,
    mutate: (d) => {
      d.frontend.auth.landing.CUSTOMER = 'admin-dashboard';
    },
    where: /#\/frontend\/auth\/landing\/CUSTOMER$/,
    message: /CUSTOMER lands on "admin-dashboard", which that role may not open/,
  },
  {
    name: "a page that loads the user's own record of something that isn't one per user",
    file: M,
    mutate: (d) => {
      page(d, 'account-home').load = { ...(page(d, 'account-home').load ?? {}), mine: { principal: 'Coupon' } };
    },
    where: /#\/frontend\/pages\/account-home\/load\/mine$/,
    message: /Coupon isn't anyone's own record: no role has it as its scope, and it has no unique "user" relation/,
  },
  // ── seed steps repeated with `each` ─────────────────────────────────────────
  {
    name: 'a step repeated with `each` that also saves a result',
    file: 'seed/scenarios.json',
    mutate: (d) => {
      const s = d.scenarios[0].steps.find((x: Json) => x.with);
      s.each = [{}, {}];
      s.save = 'twice';
    },
    where: /seed\/scenarios\.json#\/scenarios\/0\/steps\/\d+\/save$/,
    message: /a step with `each` runs several times: give each item its own `save` instead/,
  },
  // ── workflow fragments with params ──────────────────────────────────────────
  {
    name: 'a fragment used without a param it needs',
    file: 'workflows/review-moderation.workflow.json',
    mutate: (d) => withNotice(d, { use: 'tellAuthor' }),
    where: /review-moderation\.workflow\.json#\/transitions\/\d+\/effects\/\d+\/with$/,
    message: /fragment "tellAuthor" needs param "why" \(the reason, in a sentence\)/,
  },
  {
    name: 'a fragment given a param it does not have (with a suggestion)',
    file: 'workflows/review-moderation.workflow.json',
    mutate: (d) => withNotice(d, { use: 'tellAuthor', with: { why: 'Off topic', wy: 'x' } }),
    where: /review-moderation\.workflow\.json#\/transitions\/\d+\/effects\/\d+\/with\/wy$/,
    message: /fragment "tellAuthor" has no param "wy" \(did you mean "why"\?\)/,
  },
  {
    name: 'params given to a fragment that takes none',
    file: 'workflows/review-moderation.workflow.json',
    mutate: (d) => transition(d, 'unpublish').effects.push({ use: 'rateProduct', with: { scale: 10 } }),
    where: /review-moderation\.workflow\.json#\/transitions\/\d+\/effects\/\d+\/with$/,
    message: /fragment "rateProduct" takes no params/,
  },
  {
    name: "a fragment's steps that don't fit once its params are in",
    file: 'workflows/review-moderation.workflow.json',
    mutate: (d) => {
      d.fragments.refuse = { params: { status: {} }, steps: [{ assert: { '$row.title': { isNull: false } }, message: 'No title', status: '{@status}' }] };
      transition(d, 'unpublish').effects.push({ use: 'refuse', with: { status: 418 } });
    },
    where: /review-moderation\.workflow\.json#\/fragments\/refuse\/steps\//,
    message: /with this use's params: .*review-moderation\.workflow\.json#\/transitions\/\d+\/effects\/\d+/,
  },
  {
    name: 'a list column that is not a field',
    file: M,
    mutate: (d) => entity(d, 'Order').ui.list.push('totalCent'),
    where: /shopcart\.manifest\.json#\/backend\/entities\/\d+\/ui\/list/,
    message: /totalCent/,
  },
  {
    name: 'a role scoped by the link its own first move fills in (a fan holding a seat)',
    file: 'workflows/order-fulfillment.workflow.json',
    mutate: (d) => {
      d.transitions.push({ action: 'claim', label: 'Claim', from: 'PENDING_PAYMENT', to: 'PAID', roles: 'CUSTOMER', effects: [{ set: { customer: '$actor.customer.id' } }] });
    },
    where: /shopcart\.manifest\.json#\/backend\/entities\/\d+\/scope/,
    message: /CUSTOMER only sees the Orders whose customer is them, but customer is empty until their "claim" move/,
    level: 'warning',
  },
  {
    name: 'a transition to an undeclared state',
    file: 'workflows/order-fulfillment.workflow.json',
    mutate: (d) => (transition(d, 'startProcessing').to = 'PROCESING'),
    where: /order-fulfillment\.workflow\.json#\/transitions\/\d+/,
    message: /PROCESING/,
  },
  {
    name: 'a typo in an expression path (with a suggestion)',
    file: 'workflows/payment.workflow.json',
    mutate: (d) => (procedure(d, 'pay').pre.where[2].test = { '$row.attempt': { lt: '$settings.maxPaymentAttempts' } }),
    where: /payment\.workflow\.json#\/procedures\/\d+\/pre/,
    message: /no field "attempt".*attempts/,
  },
  {
    name: 'an unknown role',
    file: 'workflows/review-moderation.workflow.json',
    mutate: (d) => (transition(d, 'publish').roles = 'SUPORT|ADMIN'),
    where: /review-moderation\.workflow\.json#\/transitions\/\d+\/roles/,
    message: /unknown role "SUPORT"/,
  },
  {
    name: 'a link to a page that does not exist',
    file: M,
    mutate: (d) => (d.frontend.navbar.links[0].page = 'catalogue'),
    where: /shopcart\.manifest\.json#\/frontend\/navbar/,
    message: /catalogue/,
  },
  {
    name: 'a trigger cycle between two workflows',
    file: 'workflows/order-fulfillment.workflow.json',
    mutate: (d) => transition(d, 'markPaid').effects.push({ transition: { workflow: 'paymentFlow', action: 'capture', targets: '$row.payments' } }),
    where: /(order-fulfillment|payment)\.workflow\.json#\/transitions\/\d+\/effects/,
    message: /trigger cycle/,
  },
  {
    name: 'a duplicate JSON key',
    file: M,
    edit: (text) => text.replace('"title": "ShopCart",', '"title": "ShopCart",\n    "title": "Shop Cart",'),
    where: /shopcart\.manifest\.json#\/app\/title/,
    message: /duplicate key "title"/,
  },
  {
    // paths may cross several relations now (L3: `$row.customer.user.email` is fine); a list still has to come last
    name: 'a path that goes on past a list',
    file: 'workflows/order-fulfillment.workflow.json',
    mutate: (d) => transition(d, 'cancel').effects.push({ set: { customerNote: '$row.payments.method' } }),
    where: /order-fulfillment\.workflow\.json#\/transitions\/\d+\/effects/,
    message: /it can only be the last segment/,
  },
  {
    name: 'a workflow state with no label',
    file: M,
    mutate: (d) => delete d.frontend.labels.states.orderFulfillment.EXPIRED,
    where: /shopcart\.manifest\.json#\/frontend\/labels/,
    message: /EXPIRED/,
    level: 'warning', // the UI falls back to the humanized state name
  },
  {
    name: 'an unknown key (every object is strict)',
    file: M,
    mutate: (d) => (d.app.colour = 'violet'),
    where: /shopcart\.manifest\.json#\/app/,
    message: /colour|unrecognized/i,
  },
  {
    name: 'a value of the wrong type for a field',
    file: 'workflows/order-fulfillment.workflow.json',
    mutate: (d) => transition(d, 'cancel').effects.push({ set: { cancelledAt: true } }),
    where: /order-fulfillment\.workflow\.json#\/transitions\/\d+\/effects/,
    message: /cancelledAt|datetime|boolean/,
  },
  {
    name: 'a non-public field on an anonymous page',
    file: M,
    mutate: (d) => (findBlock(page(d, 'product'), 'productDetail').variants.stock = 'reorderPoint'),
    where: /shopcart\.manifest\.json#\/frontend\/pages\/product\/content\/\d+\/variants\/stock/,
    message: /reorderPoint is not public/,
  },
  {
    name: 'an icon name lucide does not have (with a suggestion)',
    file: M,
    mutate: (d) => (d.frontend.navbar.announcement.icon = 'Truk'),
    where: /shopcart\.manifest\.json#\/frontend\/navbar\/announcement\/icon/,
    message: /"Truk" is not a lucide icon.*Truck/,
  },
  {
    name: 'a progress step that is not a state of its workflow',
    file: M,
    mutate: (d) => (findBlock(page(d, 'account-order'), 'progress').path = ['PENDING_PAYMENT', 'PAID', 'SHIPPED', 'DELIVERD']),
    where: /shopcart\.manifest\.json#\/frontend\/pages\/account-order\/content\/\d+\/path/,
    message: /"DELIVERD" is not a orderFulfillment state.*DELIVERED/,
  },
  {
    name: 'a non-public field in testimonials on the storefront',
    file: M,
    mutate: (d) => (findBlock(page(d, 'home'), 'testimonials').author = 'customer'),
    where: /shopcart\.manifest\.json#\/frontend\/pages\/home\/content\/\d+/,
    message: /ProductReview\.customer is not public/,
  },
  {
    name: 'a design colour that is not a hex value',
    file: M,
    mutate: (d) => (d.frontend.design = { colors: { background: '#f5f1ea', foreground: '#161513', primary: 'ink' } }),
    where: /shopcart\.manifest\.json#\/frontend\/design\/colors\/primary/,
    message: /hex colour/,
  },
  {
    name: 'a design font the generator cannot load',
    file: M,
    mutate: (d) => (d.frontend.design = { typography: { heading: 'comic-sans' } }),
    where: /shopcart\.manifest\.json#\/frontend\/design\/typography\/heading/,
    message: /Invalid option/,
  },
  {
    name: 'CTA route params that do not fit the target page',
    file: M,
    mutate: (d) => (findBlock(page(d, 'home'), 'hero').cta.params = { slug: 'audio' }),
    where: /shopcart\.manifest\.json#\/frontend\/pages\/home\/content\/\d+\/cta\/params/,
    message: /has no \[slug\] segment/,
  },
  {
    name: 'an unknown text key (with a suggestion)',
    file: M,
    mutate: (d) => (d.frontend.text = { 'cart.titel': 'Your bag' }),
    where: /shopcart\.manifest\.json#\/frontend\/text\/cart\.titel/,
    message: /unknown text key "cart\.titel" \(did you mean "cart\.title"\?\)/,
  },
  {
    name: 'a text key under the wrong area (same leaf elsewhere)',
    file: M,
    mutate: (d) => (d.frontend.text = { 'cart.placeOrder': 'Buy' }),
    where: /shopcart\.manifest\.json#\/frontend\/text\/cart\.placeOrder/,
    message: /did you mean "checkout\.placeOrder"/,
  },
  {
    name: 'a text placeholder the default does not have',
    file: M,
    mutate: (d) => (d.frontend.text = { 'cart.empty.title': '{name} is empty' }),
    where: /shopcart\.manifest\.json#\/frontend\/text\/cart\.empty\.title/,
    message: /unknown placeholder "\{name\}" — this text has \{title\}, \{brand\}/,
  },
  {
    name: 'a text filter that does not exist',
    file: M,
    mutate: (d) => (d.frontend.text = { 'record.new': 'New {entity|title}' }),
    where: /shopcart\.manifest\.json#\/frontend\/text\/record\.new/,
    message: /unknown filter "\|title"/,
  },
  {
    name: 'plural forms without "other"',
    file: M,
    mutate: (d) => (d.frontend.text = { 'cart.items': { one: '{n} piece' } }),
    where: /shopcart\.manifest\.json#\/frontend\/text\/cart\.items/,
    message: /plural forms need "other"/,
  },
  {
    name: 'plural forms on a text that does not depend on a count',
    file: M,
    mutate: (d) => (d.frontend.text = { 'cart.title': { one: 'Bag', other: 'Bags' } }),
    where: /shopcart\.manifest\.json#\/frontend\/text\/cart\.title/,
    message: /does not depend on a count/,
  },
  {
    name: 'a plural form the locale never uses',
    file: M,
    mutate: (d) => (d.frontend.text = { 'cart.items': { one: '{n} piece', few: '{n} pieces', other: '{n} pieces' } }),
    where: /shopcart\.manifest\.json#\/frontend\/text\/cart\.items\/few/,
    message: /never uses the plural form "few"/,
    level: 'warning',
  },
  {
    name: 'a sign-in aside style that does not exist',
    file: M,
    mutate: (d) => (page(d, 'login').aside.style = 'fullscreen'),
    where: /shopcart\.manifest\.json#\/frontend\/pages\/[^/]+\/aside\/style/,
    message: /Invalid option/,
  },
  {
    name: 'a misspelled console navigation',
    file: M,
    mutate: (d) => (d.frontend.design = { console: { nav: 'top-bar' } }),
    where: /shopcart\.manifest\.json#\/frontend\/design\/console\/nav/,
    message: /Invalid option/,
  },
  {
    name: 'a checkout input the checkout UI never sends',
    file: M,
    mutate: (d) => (d.frontend.flows[0].steps.find((s: Json) => s.input === 'shippingMethodId').input = 'deliveryId'),
    where: /shopcart\.manifest\.json#\/frontend\/flows\/checkout\/steps\/\d+\/input/,
    message: /"deliveryId" is not a checkout input/,
  },
  {
    name: 'a staff list that non-admins can open',
    file: M,
    mutate: (d) => (page(d, 'admin-staff').roles = '@STAFF'),
    where: /shopcart\.manifest\.json#\/frontend\/pages\/admin-staff\/content\/0/,
    message: /staff list is for admins only/,
  },
  {
    name: 'a staff list filtered by a role that is not staff',
    file: M,
    mutate: (d) => (findBlock(page(d, 'admin-staff'), 'staffUsers').show = ['CUSTOMER']),
    where: /shopcart\.manifest\.json#\/frontend\/pages\/admin-staff\/content\/0\/show\/0/,
    message: /"CUSTOMER" is not a staff role/,
  },
  {
    name: 'a register form naming a registration that does not exist',
    file: M,
    mutate: (d) => (findBlock(page(d, 'register'), 'authForm').registration = 'customerSignUp'),
    where: /shopcart\.manifest\.json#\/frontend\/pages\/register\/content\/0\/registration/,
    message: /unknown registration "customerSignUp"/,
  },
  {
    name: 'demo accounts on the register form',
    file: M,
    mutate: (d) => (findBlock(page(d, 'register'), 'authForm').demo = false),
    where: /shopcart\.manifest\.json#\/frontend\/pages\/register\/content\/0\/demo/,
    message: /only offered on the sign-in form/,
  },
  {
    name: 'two registrations with the same name',
    file: 'workflows/registration.workflow.json',
    mutate: () => {},
    add: { 'workflows/registration-b.workflow.json': JSON.parse(readFileSync(join(SPEC, 'workflows/registration.workflow.json'), 'utf8')) },
    where: /registration(-b)?\.workflow\.json#\/name/,
    message: /a second registration named "customerSignup" \(first: workflows\/registration/,
  },
  {
    name: 'two default registrations',
    file: 'workflows/registration.workflow.json',
    mutate: (d) => (d.default = true),
    add: { 'workflows/registration-b.workflow.json': { ...JSON.parse(readFileSync(join(SPEC, 'workflows/registration.workflow.json'), 'utf8')), name: 'quickSignup', default: true } },
    where: /registration(-b)?\.workflow\.json#\/default/,
    message: /two default registrations/,
  },
  {
    name: 'a view register form naming an unknown registration',
    file: M,
    mutate: (d) => {
      page(d, 'register').view = [{ el: 'form', action: { auth: 'register', registration: 'customerSignUp' }, children: [{ el: 'button', action: 'submit', text: 'Go' }] }];
      delete page(d, 'register').content;
    },
    where: /shopcart\.manifest\.json#\/frontend\/pages\/register\/view\/0\/action\/registration/,
    message: /unknown registration "customerSignUp".*customerSignup/,
  },
  {
    name: 'a role scoped to an entity through two relations',
    file: M,
    mutate: (d) => {
      const order = entity(d, 'Order');
      order.fields.giftFrom = { relation: 'Customer', onDelete: 'Restrict', inverse: 'giftOrders' };
      d.backend.scopes[0].entities.push({ entity: 'Order', via: 'giftFrom' });
    },
    where: /shopcart\.manifest\.json#\/backend\/scopes\/0\/entities\/\d+/,
    message: /Order is already scoped for CUSTOMER via "customer"/,
  },
  {
    name: 'a role with two scopes',
    file: M,
    mutate: (d) => d.backend.scopes.push({ ...d.backend.scopes[0], entities: [{ entity: 'Address', via: 'customer' }] }),
    where: /shopcart\.manifest\.json#\/backend\/scopes\/1\/role/,
    message: /role CUSTOMER has a second scope/,
  },
  {
    name: 'a list filter on a field that does not exist',
    file: M,
    mutate: (d) => (entity(d, 'Order').ui.filters = { minTotal: { field: 'totalCent', op: 'gte' } }),
    where: /shopcart\.manifest\.json#\/backend\/entities\/\d+\/ui\/filters\/minTotal\/field/,
    message: /Order has no field "totalCent" \(did you mean "totalCents"\?\)/,
  },
  {
    name: 'a list filter comparing a text field by range',
    file: M,
    mutate: (d) => (entity(d, 'Order').ui.filters = { after: { field: 'orderNumber', op: 'gte' } }),
    where: /ui\/filters\/after\/op/,
    message: /"gte" doesn't apply to string field Order\.orderNumber \(use eq, in\)/,
  },
  {
    name: 'a list filter named like a reserved query param',
    file: M,
    mutate: (d) => (entity(d, 'Order').ui.filters = { sort: { field: 'totalCents', op: 'gte' } }),
    where: /ui\/filters\/sort$/,
    message: /"sort" is a reserved query param/,
  },
  {
    name: '"days" between something that is not a date',
    file: 'workflows/order-fulfillment.workflow.json',
    mutate: (d) => transition(d, 'cancel').effects.push({ set: { unitsReturned: { days: ['$row.totalCents', '$now'] } } }),
    where: /order-fulfillment\.workflow\.json#\/transitions\/\d+\/effects/,
    message: /"days" counts between two dates or datetimes/,
  },
];

let failed = 0;
const root = mkdtempSync(join(tmpdir(), 'app-negative-'));
try {
  const fresh = () => {
    const dir = join(root, 'shopcart');
    rmSync(dir, { recursive: true, force: true });
    cpSync(SPEC, dir, { recursive: true });
    return dir;
  };
  const clean = planApp('shopcart', { specDir: fresh() });
  if (clean.diagnostics.errors.length) {
    console.log(`✗ the unmodified copy has errors:\n${clean.diagnostics.format()}`);
    process.exit(1);
  }
  console.log('  ✓ unmodified spec: 0 errors');
  for (const c of cases) {
    const dir = fresh();
    const path = join(dir, c.file);
    const text = readFileSync(path, 'utf8');
    for (const [rel, json] of Object.entries(c.add ?? {})) writeFileSync(join(dir, rel), JSON.stringify(json, null, 2));
    if (c.edit) writeFileSync(path, c.edit(text));
    else {
      const doc = JSON.parse(text);
      c.mutate!(doc);
      writeFileSync(path, JSON.stringify(doc, null, 2));
    }
    const diags = planApp('shopcart', { specDir: dir }).diagnostics;
    const errors = c.level === 'warning' ? diags.warnings : diags.errors;
    const hit = errors.find((e) => c.where.test(e.where) && c.message.test(e.message));
    if (hit) console.log(`  ✓ ${c.name}\n      ${hit.where}: ${hit.message}`);
    else {
      failed++;
      console.log(`  ✗ ${c.name} — not reported. Errors were:\n${errors.map((e) => `      ${e.where}: ${e.message}`).join('\n') || '      (none)'}`);
    }
  }
} finally {
  rmSync(root, { recursive: true, force: true });
}
console.log(`\n${failed ? '✗' : '✓'} negative fixtures: ${cases.length - failed}/${cases.length} mistakes caught`);
process.exit(failed ? 1 : 0);
