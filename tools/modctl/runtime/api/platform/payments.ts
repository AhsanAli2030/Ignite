import { Injectable } from '@nestjs/common';

export interface CardInput {
  number: string;
  expMonth: number;
  expYear: number;
  cvc: string;
  name?: string;
}

export type ChargeResult =
  | { approved: true; reference: string; brand: string; last4: string; message: string; code: 'approved' }
  | { approved: false; reference: ''; brand: string; last4: string; message: string; code: 'card_declined' | 'insufficient_funds' };

/**
 * Payment provider seam. Card data is passed through, never persisted or
 * logged — only brand + last4 come back for the record.
 */
export abstract class PaymentGateway {
  abstract charge(req: { amountCents: number; currency: string; card: CardInput; reference: string }): Promise<ChargeResult>;
  /** P23: keep a card for later charges (a subscription): its token, never its number, is stored. */
  abstract save(card: CardInput): Promise<{ token: string; brand: string; last4: string; expMonth: number; expYear: number }>;
  /** P23: charge a kept card. */
  abstract chargeSaved(req: { amountCents: number; currency: string; token: string; reference: string }): Promise<ChargeResult>;
}

/** Thrown for a card the simulator does not know (→ 400, nothing persisted). */
export class InvalidCardError extends Error {}

export function luhnOk(digits: string): boolean {
  let sum = 0;
  let alt = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = digits.charCodeAt(i) - 48;
    if (alt) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alt = !alt;
  }
  return digits.length >= 12 && sum % 10 === 0;
}

export function brandOf(digits: string): string {
  if (/^4/.test(digits)) return 'visa';
  if (/^(5[1-5]|2[2-7])/.test(digits)) return 'mastercard';
  if (/^3[47]/.test(digits)) return 'amex';
  return 'card';
}

/**
 * Simulated gateway (no keys, deterministic):
 *   4242 4242 4242 4242 → approved
 *   4000 0000 0000 0002 → declined (card_declined)
 *   4000 0000 0000 9995 → declined (insufficient_funds)
 * Anything else that passes Luhn → InvalidCardError ("use a test card").
 */
@Injectable()
export class SimulatedPaymentGateway extends PaymentGateway {
  private seq = 0;

  async charge(req: { amountCents: number; currency: string; card: CardInput; reference: string }): Promise<ChargeResult> {
    const digits = String(req.card.number ?? '').replace(/\D/g, '');
    const last4 = digits.slice(-4);
    const brand = brandOf(digits);
    if (!luhnOk(digits)) throw new InvalidCardError('That card number is not valid.');
    const now = new Date();
    const expired =
      req.card.expYear < now.getUTCFullYear() ||
      (req.card.expYear === now.getUTCFullYear() && req.card.expMonth < now.getUTCMonth() + 1);
    if (expired) throw new InvalidCardError('That card has expired.');
    if (digits === '4242424242424242') {
      this.seq += 1;
      return {
        approved: true,
        reference: `SIM-${req.reference}-${Date.now().toString(36).toUpperCase()}${this.seq}`,
        brand,
        last4,
        message: 'Payment approved',
        code: 'approved',
      };
    }
    if (digits === '4000000000000002') {
      return { approved: false, reference: '', brand, last4, message: 'Your card was declined.', code: 'card_declined' };
    }
    if (digits === '4000000000009995') {
      return { approved: false, reference: '', brand, last4, message: 'Your card has insufficient funds.', code: 'insufficient_funds' };
    }
    throw new InvalidCardError('Use a test card: 4242 4242 4242 4242 (approved) or 4000 0000 0000 0002 (declined).');
  }

  /** The simulator "keeps" one of its test cards by naming it (no real number is ever accepted, so none is kept). */
  async save(card: CardInput) {
    const digits = String(card.number ?? '').replace(/\D/g, '');
    if (!luhnOk(digits)) throw new InvalidCardError('That card number is not valid.');
    if (!['4242424242424242', '4000000000000002', '4000000000009995'].includes(digits)) throw new InvalidCardError('Use a test card: 4242 4242 4242 4242 (approved) or 4000 0000 0000 0002 (declined).');
    const now = new Date();
    if (card.expYear < now.getUTCFullYear() || (card.expYear === now.getUTCFullYear() && card.expMonth < now.getUTCMonth() + 1)) throw new InvalidCardError('That card has expired.');
    return { token: `sim_${digits}`, brand: brandOf(digits), last4: digits.slice(-4), expMonth: card.expMonth, expYear: card.expYear };
  }

  async chargeSaved(req: { amountCents: number; currency: string; token: string; reference: string }): Promise<ChargeResult> {
    const digits = req.token.startsWith('sim_') ? req.token.slice(4) : '';
    return this.charge({ amountCents: req.amountCents, currency: req.currency, reference: req.reference, card: { number: digits, expMonth: 12, expYear: new Date().getUTCFullYear() + 5, cvc: '000' } });
  }
}
