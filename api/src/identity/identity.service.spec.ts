import type { Sequelize } from 'sequelize';
import { IdentityService, LEGACY_ISSUER } from './identity.service';
import { appSequelize } from '../testing/db';

describe('IdentityService', () => {
  let sequelize: Sequelize;
  let identity: IdentityService;
  const iss = 'http://kc.test/realms/thingsvu';
  const n = Date.now().toString(36);

  beforeAll(() => {
    sequelize = appSequelize();
    identity = new IdentityService(sequelize);
  });
  afterAll(() => sequelize.close());

  it('returns the same user for the same (iss, sub) even if the email changes', async () => {
    const a = await identity.resolveUser({
      issuer: iss,
      subject: `sub-${n}`,
      email: `a-${n}@x.test`,
    });
    const b = await identity.resolveUser({
      issuer: iss,
      subject: `sub-${n}`,
      email: `new-${n}@x.test`,
    });
    expect(b.userId).toBe(a.userId);
  });

  it('does not link accounts by email: a different subject is a different user', async () => {
    const a = await identity.resolveUser({
      issuer: iss,
      subject: `s1-${n}`,
      email: `same-${n}@x.test`,
    });
    const b = await identity.resolveUser({
      issuer: iss,
      subject: `s2-${n}`,
      email: `same-${n}@x.test`,
    });
    expect(b.userId).not.toBe(a.userId);
  });

  it('does not treat the same subject from another issuer as the same user', async () => {
    const a = await identity.resolveUser({
      issuer: iss,
      subject: `x-${n}`,
      email: `x-${n}@x.test`,
    });
    const b = await identity.resolveUser({
      issuer: 'http://other-idp.test',
      subject: `x-${n}`,
      email: `x-${n}@x.test`,
    });
    expect(b.userId).not.toBe(a.userId);
  });

  it('re-keys a backfilled legacy identity to the real issuer on first login', async () => {
    const [[u]] = (await sequelize.query(
      `INSERT INTO app.users (email) VALUES ('legacy-${n}@x.test') RETURNING id`,
    )) as [{ id: string }[], unknown];
    await sequelize.query(
      `INSERT INTO app.user_identities (user_id, issuer, subject) VALUES (:id, :legacy, :sub)`,
      { replacements: { id: u.id, legacy: LEGACY_ISSUER, sub: `legacy-${n}` } },
    );
    const r = await identity.resolveUser({
      issuer: iss,
      subject: `legacy-${n}`,
      email: `legacy-${n}@x.test`,
    });
    expect(r.userId).toBe(u.id);
    const [rows] = await sequelize.query(
      `SELECT issuer FROM app.user_identities WHERE user_id = :id`,
      { replacements: { id: u.id } },
    );
    expect(rows).toEqual([{ issuer: iss }]);
  });
});
