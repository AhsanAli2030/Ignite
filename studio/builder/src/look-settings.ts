/**
 * The look settings an admin chooses in Studio's Settings, as the API passes them to a runner's environment (studio/api
 * settings.service.ts `lookEnv`). "Use saved looks only": every app wears a saved design, whatever it scored — of the saved
 * designs rated within a point of the best, the one worn least lately — with only its finish kept and its layout drawn for the
 * app (app-library.ts `matchAppLook`, `tailorStart`); every website wears the saved design that suits it best, tailored to it
 * (site/library-match.ts `matchDesign`). Both with `savedOnly`; Studio designs a new one only when no saved design can be used.
 */
export const savedLooksOnly = () => process.env.STUDIO_LOOK_SAVED_ONLY === '1';
