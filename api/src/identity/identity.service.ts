import { Inject, Injectable } from '@nestjs/common';
import { getConnectionToken } from '@nestjs/sequelize';
import { QueryTypes, type Sequelize } from 'sequelize';

export const LEGACY_ISSUER = 'legacy:keycloak';

export interface VerifiedPrincipal {
  issuer: string;
  subject: string;
  email: string;
  displayName?: string | null;
}

/**
 * Maps a verified OIDC principal (iss, sub) to one internal user id.
 * Email is profile data only, never the identity key (spec v2.2 §6.4).
 */
@Injectable()
export class IdentityService {
  constructor(
    @Inject(getConnectionToken()) private readonly sequelize: Sequelize,
  ) {}

  async resolveUser(
    p: VerifiedPrincipal,
  ): Promise<{ userId: string; status: string }> {
    return this.sequelize.transaction(async (transaction) => {
      const found = await this.sequelize.query<{
        user_id: string;
        status: string;
      }>(
        `SELECT i.user_id, u.status FROM app.user_identities i JOIN app.users u ON u.id = i.user_id
         WHERE i.issuer = :issuer AND i.subject = :subject`,
        {
          replacements: { issuer: p.issuer, subject: p.subject },
          type: QueryTypes.SELECT,
          transaction,
        },
      );
      if (found[0]) {
        await this.sequelize.query(
          `UPDATE app.users SET email = :email, updated_at = now() WHERE id = :id AND email <> :email`,
          {
            replacements: { id: found[0].user_id, email: p.email },
            transaction,
          },
        );
        return { userId: found[0].user_id, status: found[0].status };
      }

      // Phase 1.1 backfill: same Keycloak, so a legacy row with this subject
      // is the same person. Re-key it to the real issuer once.
      const legacy = await this.sequelize.query<{
        user_id: string;
        status: string;
      }>(
        `UPDATE app.user_identities i SET issuer = :issuer
         FROM app.users u
         WHERE u.id = i.user_id AND i.issuer = :legacy AND i.subject = :subject
         RETURNING i.user_id, u.status`,
        {
          replacements: {
            issuer: p.issuer,
            legacy: LEGACY_ISSUER,
            subject: p.subject,
          },
          type: QueryTypes.SELECT,
          transaction,
        },
      );
      if (legacy[0])
        return { userId: legacy[0].user_id, status: legacy[0].status };

      const [created] = await this.sequelize.query<{ id: string }>(
        `INSERT INTO app.users (email, display_name) VALUES (:email, :displayName) RETURNING id`,
        {
          replacements: { email: p.email, displayName: p.displayName ?? null },
          type: QueryTypes.SELECT,
          transaction,
        },
      );
      await this.sequelize.query(
        `INSERT INTO app.user_identities (user_id, issuer, subject) VALUES (:userId, :issuer, :subject)`,
        {
          replacements: {
            userId: created.id,
            issuer: p.issuer,
            subject: p.subject,
          },
          transaction,
        },
      );
      return { userId: created.id, status: 'active' };
    });
  }
}
