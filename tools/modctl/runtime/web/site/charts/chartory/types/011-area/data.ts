// Copied from studio/sitekit by `bun run app:kit-sync`. Change it there, not here.
// SPDX-License-Identifier: MIT · Copyright (c) 2026 BEY AGENCY LTD · Chartory, usechartory.com
// 011 Area · sample data (Figma chart/011-area, crypto: daily close, Sep 10 → Oct 9). The values are the seeded
// series the Figma builder generated (exact floats, so every size lands on the same points).
import type { LineData } from "../../plots/line";

export const data: LineData = {
  vals: [3211.1023009525625, 3230.874410666653, 3224.122375391993, 3214.0655141774873, 3225.799081976665, 3229.2730827571236, 3224.2041999241824, 3236.890426683468, 3249.7035699994317, 3253.603281406035, 3263.4528921880537, 3271.2613055760326, 3286.665117333068, 3277.9293178281414, 3274.7470385312317, 3285.5788953717697, 3295.996814290479, 3279.3600810365565, 3289.1842823584957, 3289.9359001889525, 3309.7767766795478, 3324.7879541135335, 3311.047087113441, 3313.695416563421, 3333.5684823729416, 3343.5855429832754, 3351.723220865998, 3357.075395781861, 3376.4792066960495, 3412],
  min: 3200,
  max: 3500,
  ticks: ["3.5K", "3.4K", "3.3K", "3.2K"],
  yW: 40,
  area: "gradient",
  end: true,
  xl: { 0: "SEP 10", 7: "SEP 17", 14: "SEP 24", 21: "OCT 1", 29: "OCT 9" },
};
