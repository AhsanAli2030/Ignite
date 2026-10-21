import { Injectable } from '@nestjs/common';

/**
 * The only source of "now" for generated behaviour. Normally the wall clock;
 * test hooks (APP_TEST_HOOKS=true) can shift it so timers, return windows and
 * seeded history can be exercised without waiting.
 */
@Injectable()
export class Clock {
  private offsetMs = 0;

  now(): Date {
    return new Date(Date.now() + this.offsetMs);
  }

  get offset(): number {
    return this.offsetMs;
  }

  setOffset(ms: number): void {
    this.offsetMs = Number.isFinite(ms) ? ms : 0;
  }
}
