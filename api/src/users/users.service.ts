import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'node:crypto';
import type { Transaction } from 'sequelize';
import type { TenantRole } from '../common/roles';
import { TenantDb } from '../database/tenant-db.service';
import { IdentityService } from '../identity/identity.service';
import { KeycloakAdminService } from '../keycloak/keycloak-admin.service';
import { MembershipsService } from '../memberships/memberships.service';
import type { CreateUserDto } from './dto/create-user.dto';
import type { UpdateUserDto } from './dto/update-user.dto';

export interface TenantMember {
  userId: string;
  membershipId: string;
  email: string;
  displayName: string | null;
  status: 'active' | 'suspended';
  roles: TenantRole[];
}

function generateTemporaryPassword(): string {
  return randomBytes(12).toString('base64url');
}

/**
 * Members of the current tenant. A person has one account (Keycloak + app
 * user) and a membership per tenant; suspending a membership never disables
 * the account, because the person may belong to other tenants.
 */
@Injectable()
export class UsersService {
  constructor(
    private readonly keycloakAdmin: KeycloakAdminService,
    private readonly identity: IdentityService,
    private readonly memberships: MembershipsService,
    private readonly db: TenantDb,
    private readonly config: ConfigService,
  ) {}

  async create(
    dto: CreateUserDto,
  ): Promise<{ member: TenantMember; temporaryPassword?: string }> {
    // Keycloak calls stay outside the DB transaction.
    let temporaryPassword: string | undefined;
    let kcUser = await this.keycloakAdmin.findUserByEmail(dto.email);
    if (!kcUser) {
      temporaryPassword = generateTemporaryPassword();
      kcUser = await this.keycloakAdmin.createUser({
        email: dto.email,
        temporaryPassword,
        displayName: dto.displayName,
      });
    }
    const { userId } = await this.identity.resolveUser({
      issuer: this.config.get<string>('KEYCLOAK_ISSUER')!,
      subject: kcUser.id,
      email: dto.email,
      displayName: dto.displayName ?? null,
    });

    const member = await this.db.run(async (transaction, tenantId) => {
      const existing = await this.findMemberIn(userId, transaction);
      if (existing)
        throw new ConflictException('User is already a member of this tenant');
      const [m] = await this.db.select<{ id: string }>(
        `INSERT INTO app.tenant_memberships (tenant_id, user_id) VALUES (:tenantId, :userId) RETURNING id`,
        { replacements: { tenantId, userId }, transaction },
      );
      await this.db.query(
        `INSERT INTO app.membership_role_assignments (tenant_id, membership_id, role) VALUES (:tenantId, :id, :role)`,
        { replacements: { tenantId, id: m.id, role: dto.role }, transaction },
      );
      return (await this.findMemberIn(userId, transaction))!;
    });
    return { member, temporaryPassword };
  }

  findAll(): Promise<TenantMember[]> {
    return this.db.run((transaction) => this.queryMembers(transaction));
  }

  findOne(userId: string): Promise<TenantMember> {
    return this.db.run(async (transaction) => {
      const member = await this.findMemberIn(userId, transaction);
      if (!member) throw new NotFoundException(`User ${userId} not found`);
      return member;
    });
  }

  async update(userId: string, dto: UpdateUserDto): Promise<TenantMember> {
    const { member, tenantId } = await this.db.run(
      async (transaction, tenantId) => {
        const current = await this.findMemberIn(userId, transaction);
        if (!current) throw new NotFoundException(`User ${userId} not found`);
        if (dto.role !== undefined) {
          await this.db.query(
            `DELETE FROM app.membership_role_assignments WHERE membership_id = :id`,
            { replacements: { id: current.membershipId }, transaction },
          );
          await this.db.query(
            `INSERT INTO app.membership_role_assignments (tenant_id, membership_id, role) VALUES (:tenantId, :id, :role)`,
            {
              replacements: {
                tenantId,
                id: current.membershipId,
                role: dto.role,
              },
              transaction,
            },
          );
        }
        await this.db.query(
          `UPDATE app.tenant_memberships
         SET status = COALESCE(:status, status), membership_version = membership_version + 1, updated_at = now()
         WHERE id = :id`,
          {
            replacements: {
              id: current.membershipId,
              status: dto.status ?? null,
            },
            transaction,
          },
        );
        return {
          member: (await this.findMemberIn(userId, transaction))!,
          tenantId,
        };
      },
    );
    // After commit: the next request rebuilds the cached membership.
    await this.memberships.invalidate(tenantId, userId);
    return member;
  }

  async remove(userId: string): Promise<void> {
    await this.update(userId, { status: 'suspended' });
  }

  private async findMemberIn(
    userId: string,
    transaction: Transaction,
  ): Promise<TenantMember | null> {
    const rows = await this.queryMembers(transaction, userId);
    return rows[0] ?? null;
  }

  private async queryMembers(
    transaction: Transaction,
    userId?: string,
  ): Promise<TenantMember[]> {
    return this.db.select<TenantMember>(
      `SELECT u.id AS "userId", m.id AS "membershipId", u.email, u.display_name AS "displayName", m.status,
              COALESCE(array_agg(r.role ORDER BY r.role) FILTER (WHERE r.role IS NOT NULL), '{}') AS roles
       FROM app.tenant_memberships m
       JOIN app.users u ON u.id = m.user_id
       LEFT JOIN app.membership_role_assignments r ON r.tenant_id = m.tenant_id AND r.membership_id = m.id
       WHERE (CAST(:userId AS uuid) IS NULL OR m.user_id = CAST(:userId AS uuid))
       GROUP BY u.id, m.tenant_id, m.id
       ORDER BY u.email`,
      { replacements: { userId: userId ?? null }, transaction },
    );
  }
}
