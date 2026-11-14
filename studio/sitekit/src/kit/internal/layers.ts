/**
 * Whether a layer's classes give it a box of its own (a position or a size): otherwise it fills the frame, and its
 * classes (a scale, a rounding) are simply added. A layer given only `scale-110` must not lose its size.
 */
export const placesLayer = (className?: string) => !!className && /(?:^|\s)(?:[a-z]+:)*-?(?:inset|top|left|right|bottom|w|h|size|aspect|min-w|min-h|max-w|max-h)-/.test(className);
