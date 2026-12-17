import { AUTH_CONSTANTS } from '@/common/models/constants';
import { CacheKeys } from '@/common/utils/cache-keys.factory';
import { RedisService } from '@/database/redis/redis.service';
import { GoogleOAuthStateStore } from '@/modules/auth/infrastructure/cache/google-oauth-state.store';
import {
  GoogleOAuthFlow,
  GoogleOAuthFlows,
} from '@/modules/auth/infrastructure/constants/google-oauth-redirect.constants';
import { GoogleOAuthStateFailureReasons } from '@/modules/auth/infrastructure/constants/google-oauth-state.constants';
import { GoogleOAuthRequest } from '@/modules/auth/infrastructure/strategies/google-oauth-request.interface';
import { RedisContainer, StartedRedisContainer } from '@testcontainers/redis';
import Redis from 'ioredis';
import { randomUUID } from 'node:crypto';

type VerifyOutcome = { error: Error | null; codeVerifier?: string | false; info?: { reason: string } };

describe('Google OAuth state store Redis integration', () => {
  const password = 'google-oauth-state-integration';
  const loginCookie = AUTH_CONSTANTS.cookies.googleOAuthState.login;
  const linkCookie = AUTH_CONSTANTS.cookies.googleOAuthState.link;
  let container: StartedRedisContainer | undefined;
  let client: Redis | undefined;
  let redisService: RedisService;

  const request = (extra: Partial<GoogleOAuthRequest> = {}) => {
    const res = { cookie: jest.fn(), clearCookie: jest.fn() };

    return { req: { res, cookies: {}, ...extra } as unknown as GoogleOAuthRequest, res };
  };

  const start = async (flow: GoogleOAuthFlow, userId?: string) => {
    const store = new GoogleOAuthStateStore(redisService, flow);
    const { req, res } = request(userId ? { user: { id: userId } as Express.User } : {});
    const state = await new Promise<string>((resolve, reject) => {
      store.store(req, `verifier-${randomUUID()}`, undefined, {}, (error, issued) =>
        error ? reject(error) : resolve(issued!),
      );
    });

    return { state, nonce: (res.cookie.mock.calls[0] as [string, string])[1] };
  };

  const verify = (flow: GoogleOAuthFlow, state: string, extra: Partial<GoogleOAuthRequest>): Promise<VerifyOutcome> => {
    const store = new GoogleOAuthStateStore(redisService, flow);

    return new Promise(resolve => {
      store.verify(request(extra).req, state, (error, codeVerifier, info) => resolve({ error, codeVerifier, info }));
    });
  };

  beforeAll(async () => {
    container = await new RedisContainer('redis:7-alpine').withPassword(password).start();
    client = new Redis({
      host: container.getHost(),
      port: container.getPort(),
      password,
      maxRetriesPerRequest: 1,
    });
    redisService = new RedisService(client);
  });

  afterAll(async () => {
    if (client) {
      if (client.status === 'ready') {
        await client.quit();
      } else {
        client.disconnect();
      }
    }
    await container?.stop();
  });

  beforeEach(async () => {
    await client!.flushdb();
  });

  it('stores the state with a short TTL, the nonce only as a hash and no raw secrets in the key', async () => {
    const { state, nonce } = await start(GoogleOAuthFlows.LOGIN);
    const key = CacheKeys.auth.googleOAuthState(GoogleOAuthFlows.LOGIN, state);

    const ttl = await client!.ttl(key);
    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(AUTH_CONSTANTS.cookies.googleOAuthState.ttlMs / 1000);
    expect(await client!.get(key)).not.toContain(nonce);
    expect(await client!.keys('*')).toEqual([key]);
  });

  it('lets exactly one of many concurrent callbacks consume the state', async () => {
    const { state, nonce } = await start(GoogleOAuthFlows.LOGIN);

    const outcomes = await Promise.all(
      Array.from({ length: 10 }, () =>
        verify(GoogleOAuthFlows.LOGIN, state, { cookies: { [loginCookie.key]: nonce } }),
      ),
    );

    expect(outcomes.filter(outcome => typeof outcome.codeVerifier === 'string')).toHaveLength(1);
    expect(
      outcomes.filter(outcome => outcome.info?.reason === GoogleOAuthStateFailureReasons.INVALID_STATE),
    ).toHaveLength(9);
  });

  it('rejects an expired state', async () => {
    const { state, nonce } = await start(GoogleOAuthFlows.LOGIN);
    await client!.expire(CacheKeys.auth.googleOAuthState(GoogleOAuthFlows.LOGIN, state), 0);

    await expect(
      verify(GoogleOAuthFlows.LOGIN, state, { cookies: { [loginCookie.key]: nonce } }),
    ).resolves.toMatchObject({ codeVerifier: false, info: { reason: GoogleOAuthStateFailureReasons.INVALID_STATE } });
  });

  it('burns the state when the browser cookie does not match', async () => {
    const { state, nonce } = await start(GoogleOAuthFlows.LOGIN);

    await expect(verify(GoogleOAuthFlows.LOGIN, state, {})).resolves.toMatchObject({
      info: { reason: GoogleOAuthStateFailureReasons.BROWSER_MISMATCH },
    });
    await expect(
      verify(GoogleOAuthFlows.LOGIN, state, { cookies: { [loginCookie.key]: nonce } }),
    ).resolves.toMatchObject({ info: { reason: GoogleOAuthStateFailureReasons.INVALID_STATE } });
  });

  it('binds the link state to the user that started it', async () => {
    const userA = randomUUID();
    const userB = randomUUID();
    const { state: stateOfUserBSession, nonce: nonceOfUserBSession } = await start(GoogleOAuthFlows.LINK, userA);
    const { state: stateForA, nonce: nonceForA } = await start(GoogleOAuthFlows.LINK, userA);

    await expect(
      verify(GoogleOAuthFlows.LINK, stateOfUserBSession, {
        cookies: { [linkCookie.key]: nonceOfUserBSession },
        googleLinkSessionUserId: userB,
      }),
    ).resolves.toMatchObject({ info: { reason: GoogleOAuthStateFailureReasons.SESSION_MISMATCH } });

    const accepted = request({ cookies: { [linkCookie.key]: nonceForA }, googleLinkSessionUserId: userA });
    const outcome = await new Promise<VerifyOutcome>(resolve => {
      new GoogleOAuthStateStore(redisService, GoogleOAuthFlows.LINK).verify(
        accepted.req,
        stateForA,
        (error, codeVerifier, info) => resolve({ error, codeVerifier, info }),
      );
    });

    expect(outcome.codeVerifier).toEqual(expect.any(String));
    expect(accepted.req.googleLinkStateUserId).toBe(userA);
  });

  it('keeps login and link states in separate namespaces', async () => {
    const { state, nonce } = await start(GoogleOAuthFlows.LOGIN);

    await expect(
      verify(GoogleOAuthFlows.LINK, state, { cookies: { [linkCookie.key]: nonce }, googleLinkSessionUserId: 'user' }),
    ).resolves.toMatchObject({ info: { reason: GoogleOAuthStateFailureReasons.INVALID_STATE } });
  });
});
