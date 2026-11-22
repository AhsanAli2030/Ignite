// Copied from studio/sitekit by `bun run app:kit-sync`. Change it there, not here.
// SPDX-License-Identifier: MIT · Copyright (c) 2026 BEY AGENCY LTD · Chartory, usechartory.com
// 021 Gauge · sample data (Figma chart/021, logistics: fleet utilisation today, 64 vans out).
import type { SemiGaugeData } from "../../plots/semi-gauge";

export const data: SemiGaugeData = { v: 82, warn: 85, center: "64", caps: "VANS" };
