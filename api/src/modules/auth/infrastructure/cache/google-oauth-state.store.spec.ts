import { AUTH_CONSTANTS } from '@/common/models/constants';
import { RedisService } from '@/database/redis/redis.service';
import { GoogleOAuthFlows } from '@/modules/auth/infrastructure/constants/google-oauth-redirect.constants';
import { GoogleOAuthStateFailureReasons } from '@/modules/auth/infrastructure/constants/google-oauth-state.constants';
import { GoogleOAuthRequest } from '@/modules/auth/infrastructure/strategies/google-oauth-request.interface';
import { GoogleOAuthStateStore } from './google-oauth-state.store';

type StoreOutcome = { error: Error | null; state?: string };
type VerifyOutcome = { error: Error | null; codeVerifier?: string | false; info?: { reason: string } };

const loginCookie = AUTH_CONSTANTS.cookies.googleOAuthState.login;
const linkCookie = AUTH_CONSTANTS.cookies.googleOAuthState.link;

describe('GoogleOAuthStateStore', () => {
  let redisData: Map<string, { value: string; ttlMs?: number }>;
  let redis: { set: jest.Mock; getAndDelete: jest.Mock };
  let res: { cookie: jest.Mock; clearCookie: jest.Mock };

  const buildRequest = (extra: Partial<GoogleOAuthRequest> = {}): GoogleOAuthRequest =>
    ({ res, cookies: {}, ...extra }) as unknown as GoogleOAuthRequest;

  const runStore = (store: GoogleOAuthStateStore, req: GoogleOAuthRequest): Promise<StoreOutcome> =>
    new Promise(resolve => {
      store.store(req, 'code-verifier', undefined, {}, (error, state) => resolve({ error, state }));
    });

  const runVerify = (store: GoogleOAuthStateStore, req: GoogleOAuthRequest, state: unknown): Promise<VerifyOutcome> =>
    new Promise(resolve => {
      store.verify(req, state, (error, codeVerifier, info) => resolve({ error, codeVerifier, info }));
    });

  const issuedNonce = (): string => (res.cookie.mock.calls[0] as [string, string])[1];

  const startLogin = async (store: GoogleOAuthStateStore) => {
    const { state } = await runStore(store, buildRequest());

    return { state: state!, nonce: issuedNonce() };
  };

  beforeEach(() => {
    jest.clearAllMocks();
    redisData = new Map();
    redis = {
      set: jest.fn((key: string, value: unknown, ttlMs?: number) => {
        redisData.set(key, { value: JSON.stringify(value), ttlMs });
        return Promise.resolve();
      }),
      getAndDelete: jest.fn((key: string) => {
        const entry = redisData.get(key);
        redisData.delete(key);
        return Promise.resolve(entry?.value ?? null);
      }),
    };
    res = { cookie: jest.fn(), clearCookie: jest.fn() };
  });

  const loginStore = () => new GoogleOAuthStateStore(redis as unknown as RedisService, GoogleOAuthFlows.LOGIN);
  const linkStore = () => new GoogleOAuthStateStore(redis as unknown as RedisService, GoogleOAuthFlows.LINK);

  it('exposes the arities passport-oauth2 uses to pick the PKCE store/verify signatures', () => {
    const store = loginStore();

    expect(store.store.length).toBe(5);
    expect(store.verify.length).toBe(3);
  });

  describe('store', () => {
    it('issues a random state, persists only the nonce hash with a short TTL and sets a restricted HttpOnly cookie', async () => {
      const { error, state } = await runStore(loginStore(), buildRequest());
      const nonce = issuedNonce();

      expect(error).toBeNull();
      expect(state).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(nonce).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(res.cookie).toHaveBeenCalledWith(loginCookie.key, nonce, {
        httpOnly: true,
        secure: AUTH_CONSTANTS.cookies.secure,
        sameSite: 'lax',
        path: loginCookie.path,
        maxAge: AUTH_CONSTANTS.cookies.googleOAuthState.ttlMs,
      });

      const [, entry] = [...redisData.entries()][0];
      expect(entry.ttlMs).toBe(AUTH_CONSTANTS.cookies.googleOAuthState.ttlMs);
      expect(JSON.parse(entry.value)).toEqual({
        codeVerifier: 'code-verifier',
        nonceHash: expect.any(String) as string,
      });
      expect(entry.value).not.toContain(nonce);
    });

    it('issues a different state and nonce on every start', async () => {
      const store = loginStore();

      const first = await startLogin(store);
      res.cookie.mockClear();
      const second = await startLogin(store);

      expect(second.state).not.toBe(first.state);
      expect(second.nonce).not.toBe(first.nonce);
    });

    it('associates the authenticated user with the link state and uses the link cookie', async () => {
      const { error } = await runStore(linkStore(), buildRequest({ user: { id: 'user-a' } as Express.User }));

      expect(error).toBeNull();
      expect(res.cookie).toHaveBeenCalledWith(
        linkCookie.key,
        expect.any(String),
        expect.objectContaining({ path: linkCookie.path }),
      );
      expect(JSON.parse([...redisData.values()][0].value)).toMatchObject({ userId: 'user-a' });
    });

    it('fails the link start without an authenticated user, issuing no state or cookie', async () => {
      const { error } = await runStore(linkStore(), buildRequest());

      expect(error).toBeInstanceOf(Error);
      expect(redisData.size).toBe(0);
      expect(res.cookie).not.toHaveBeenCalled();
    });

    it('does not set the cookie when Redis fails', async () => {
      redis.set.mockRejectedValue(new Error('redis down'));

      const { error } = await runStore(loginStore(), buildRequest());

      expect(error).toEqual(new Error('redis down'));
      expect(res.cookie).not.toHaveBeenCalled();
    });
  });

  describe('verify (login)', () => {
    it('returns the PKCE verifier and clears the cookie for the browser that started the flow', async () => {
      const store = loginStore();
      const { state, nonce } = await startLogin(store);

      const outcome = await runVerify(store, buildRequest({ cookies: { [loginCookie.key]: nonce } }), state);

      expect(outcome).toEqual({ error: null, codeVerifier: 'code-verifier', info: undefined });
      expect(res.clearCookie).toHaveBeenCalledWith(
        loginCookie.key,
        expect.objectContaining({ path: loginCookie.path, httpOnly: true }),
      );
    });

    it('rejects a reused state', async () => {
      const store = loginStore();
      const { state, nonce } = await startLogin(store);
      const req = buildRequest({ cookies: { [loginCookie.key]: nonce } });

      await runVerify(store, req, state);

      await expect(runVerify(store, req, state)).resolves.toMatchObject({
        codeVerifier: false,
        info: { reason: GoogleOAuthStateFailureReasons.INVALID_STATE },
      });
    });

    it('rejects an unknown or expired state', async () => {
      const store = loginStore();
      const { nonce } = await startLogin(store);

      await expect(
        runVerify(store, buildRequest({ cookies: { [loginCookie.key]: nonce } }), 'A'.repeat(43)),
      ).resolves.toMatchObject({ codeVerifier: false, info: { reason: GoogleOAuthStateFailureReasons.INVALID_STATE } });
    });

    it('rejects a callback without the state cookie without touching the response cookies', async () => {
      const store = loginStore();
      const { state } = await startLogin(store);

      const outcome = await runVerify(store, buildRequest(), state);

      expect(outcome).toMatchObject({
        codeVerifier: false,
        info: { reason: GoogleOAuthStateFailureReasons.BROWSER_MISMATCH },
      });
      expect(res.clearCookie).not.toHaveBeenCalled();
    });

    it('rejects a cookie that does not match the state and burns the state', async () => {
      const store = loginStore();
      const { state, nonce } = await startLogin(store);

      await expect(
        runVerify(store, buildRequest({ cookies: { [loginCookie.key]: 'B'.repeat(43) } }), state),
      ).resolves.toMatchObject({ info: { reason: GoogleOAuthStateFailureReasons.BROWSER_MISMATCH } });

      await expect(
        runVerify(store, buildRequest({ cookies: { [loginCookie.key]: nonce } }), state),
      ).resolves.toMatchObject({ info: { reason: GoogleOAuthStateFailureReasons.INVALID_STATE } });
    });

    it.each([
      ['missing', undefined, GoogleOAuthStateFailureReasons.MISSING_STATE],
      ['empty', '', GoogleOAuthStateFailureReasons.MISSING_STATE],
      ['repeated parameter', ['a', 'b'], GoogleOAuthStateFailureReasons.INVALID_STATE],
      ['malformed', 'not-a-state', GoogleOAuthStateFailureReasons.INVALID_STATE],
    ])('rejects a %s state without querying Redis', async (_label, state, reason) => {
      const outcome = await runVerify(loginStore(), buildRequest({ cookies: { [loginCookie.key]: 'x' } }), state);

      expect(outcome).toMatchObject({ codeVerifier: false, info: { reason } });
      expect(redis.getAndDelete).not.toHaveBeenCalled();
    });

    it('does not accept a link-flow state in the login flow', async () => {
      const link = linkStore();
      const { state } = await runStore(link, buildRequest({ user: { id: 'user-a' } as Express.User }));
      const nonce = issuedNonce();

      await expect(
        runVerify(loginStore(), buildRequest({ cookies: { [loginCookie.key]: nonce } }), state),
      ).resolves.toMatchObject({ info: { reason: GoogleOAuthStateFailureReasons.INVALID_STATE } });
    });

    it('propagates Redis failures as errors', async () => {
      redis.getAndDelete.mockRejectedValue(new Error('redis down'));

      const outcome = await runVerify(loginStore(), buildRequest(), 'A'.repeat(43));

      expect(outcome.error).toEqual(new Error('redis down'));
    });
  });

  describe('verify (link)', () => {
    const startLink = async (store: GoogleOAuthStateStore, userId: string) => {
      const { state } = await runStore(store, buildRequest({ user: { id: userId } as Express.User }));

      return { state: state!, nonce: issuedNonce() };
    };

    it('accepts the same browser and the same session user and exposes the state user', async () => {
      const store = linkStore();
      const { state, nonce } = await startLink(store, 'user-a');
      const req = buildRequest({ cookies: { [linkCookie.key]: nonce }, googleLinkSessionUserId: 'user-a' });

      await expect(runVerify(store, req, state)).resolves.toMatchObject({ codeVerifier: 'code-verifier' });
      expect(req.googleLinkStateUserId).toBe('user-a');
    });

    it.each([
      ['another user', 'user-b'],
      ['no session', null],
      ['an unresolved session', undefined],
    ])('rejects the callback when the session belongs to %s', async (_label, sessionUserId) => {
      const store = linkStore();
      const { state, nonce } = await startLink(store, 'user-a');
      const req = buildRequest({ cookies: { [linkCookie.key]: nonce }, googleLinkSessionUserId: sessionUserId });

      await expect(runVerify(store, req, state)).resolves.toMatchObject({
        codeVerifier: false,
        info: { reason: GoogleOAuthStateFailureReasons.SESSION_MISMATCH },
      });
      expect(req.googleLinkStateUserId).toBeUndefined();
    });

    it('rejects the callback without the link cookie even for the right user', async () => {
      const store = linkStore();
      const { state } = await startLink(store, 'user-a');

      await expect(runVerify(store, buildRequest({ googleLinkSessionUserId: 'user-a' }), state)).resolves.toMatchObject(
        {
          info: { reason: GoogleOAuthStateFailureReasons.BROWSER_MISMATCH },
        },
      );
    });
  });
});
