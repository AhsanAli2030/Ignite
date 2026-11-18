import { afterEach, describe, expect, test } from 'bun:test';
import { apiBase } from '../../../apps/web/src/lib/services/api-client';
import { previewEnv, previewHost, studioOrigin } from '../src/studio/preview.service';

/**
 * A preview is shown in a frame inside Studio's page. A browser keeps an app's session cookie in a frame only when the frame is the same site as the page:
 * so the preview is served by the name Studio is opened by, the app asks its API by that name, and its cookies carry its own name (a host's ports share cookies).
 */
describe('where a preview is served', () => {
  const was = process.env.STUDIO_WEB_URL;
  afterEach(() => { if (was === undefined) delete process.env.STUDIO_WEB_URL; else process.env.STUDIO_WEB_URL = was; });

  test('the host is STUDIO_WEB_URL’s, and this machine when it is not set or is not an address', () => {
    delete process.env.STUDIO_WEB_URL;
    expect(previewHost()).toBe('localhost');
    process.env.STUDIO_WEB_URL = ' http://Arch.Tail2de24e.ts.net:3230/ ';
    expect(previewHost()).toBe('arch.tail2de24e.ts.net');
    process.env.STUDIO_WEB_URL = 'http://localhost:3200';
    expect(previewHost()).toBe('localhost');
    for (const bad of ['arch.ts.net', 'not an address', '', '  ']) {
      process.env.STUDIO_WEB_URL = bad;
      expect(previewHost()).toBe('localhost');
    }
  });

  test('a preview is told the host it is opened by, the address its bridge answers, and an app the name its cookies carry', () => {
    process.env.STUDIO_WEB_URL = 'http://arch.tail2de24e.ts.net:3230';
    expect(previewEnv('leavedesk', 'app')).toEqual({ DEV_ALLOWED_ORIGINS: 'arch.tail2de24e.ts.net', NEXT_PUBLIC_STUDIO_ORIGIN: 'http://arch.tail2de24e.ts.net:3230', AUTH_COOKIE_PREFIX: 'leavedesk_' });
    expect(previewEnv('bakery', 'site')).toEqual({ DEV_ALLOWED_ORIGINS: 'arch.tail2de24e.ts.net', NEXT_PUBLIC_STUDIO_ORIGIN: 'http://arch.tail2de24e.ts.net:3230' });
  });

  test('the address is an origin: scheme, host and port, with no path, and the default port left out', () => {
    process.env.STUDIO_WEB_URL = ' http://arch.example:3230/some/path?x=1 ';
    expect(previewEnv('leavedesk', 'app').NEXT_PUBLIC_STUDIO_ORIGIN).toBe('http://arch.example:3230');
    expect(previewEnv('bakery', 'site').NEXT_PUBLIC_STUDIO_ORIGIN).toBe('http://arch.example:3230');
    process.env.STUDIO_WEB_URL = 'https://studio.example.com:443/';
    expect(studioOrigin()).toBe('https://studio.example.com');
  });

  test('the address is left out, for an app and a site, when STUDIO_WEB_URL is not set or is not an address', () => {
    for (const bad of [undefined, '', '  ', 'not a url', 'arch.ts.net', 'arch.ts.net:3230']) {
      if (bad === undefined) delete process.env.STUDIO_WEB_URL; else process.env.STUDIO_WEB_URL = bad;
      expect(studioOrigin()).toBeUndefined();
      for (const kind of ['app', 'site'] as const) expect(previewEnv('leavedesk', kind)).not.toHaveProperty('NEXT_PUBLIC_STUDIO_ORIGIN');
    }
  });
});

describe('the generated app, opened by a name that is not localhost', () => {
  test('the API is asked by the name the page was opened by, on the configured port', () => {
    expect(apiBase('http://localhost:5103', 'arch.tail2de24e.ts.net')).toBe('http://arch.tail2de24e.ts.net:5103');
    expect(apiBase('http://127.0.0.1:5103/', '192.168.1.20')).toBe('http://192.168.1.20:5103');
  });
  test('a page on this machine, a server render and an API on a real host keep the configured address', () => {
    expect(apiBase('http://localhost:5103', 'localhost')).toBe('http://localhost:5103');
    expect(apiBase('http://localhost:5103', undefined)).toBe('http://localhost:5103');
    expect(apiBase('https://api.example.com', 'app.example.com')).toBe('https://api.example.com');
    expect(apiBase('not a url', 'arch.tail2de24e.ts.net')).toBe('not a url');
  });
  test('its session cookies carry AUTH_COOKIE_PREFIX, and are plain without it', async () => {
    const file = '../../../apps/api/src/auth/auth.cookies.ts';
    delete process.env.AUTH_COOKIE_PREFIX;
    const plain = await import(`${file}?plain`);
    expect([plain.ACCESS_COOKIE, plain.REFRESH_COOKIE]).toEqual(['access_token', 'refresh_token']);
    process.env.AUTH_COOKIE_PREFIX = 'leavedesk_';
    try {
      const named = await import(`${file}?named`);
      expect([named.ACCESS_COOKIE, named.REFRESH_COOKIE]).toEqual(['leavedesk_access_token', 'leavedesk_refresh_token']);
    } finally { delete process.env.AUTH_COOKIE_PREFIX; }
  });
});
