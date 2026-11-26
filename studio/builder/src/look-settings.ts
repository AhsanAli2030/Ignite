/**
 * The look settings an admin chooses in Studio's Settings, as the API passes them to a runner's environment (studio/api
 * settings.service.ts `lookEnv`). "Use saved looks only": every app and every website wears the saved design that suits it
 * best, tailored to it, and Studio designs a new one only when no saved design can be used (app-library.ts `matchAppLook`,
 * site/library-match.ts `matchDesign`, both with `savedOnly`).
 */
export const savedLooksOnly = () => process.env.STUDIO_LOOK_SAVED_ONLY === '1';
