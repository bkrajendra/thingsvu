# Test cases: Tenant access control

Spec: [spec.md](spec.md) · Last reviewed: 2026-12-07

| ID | AC | Level | Given | When | Then |
|---|---|---|---|---|---|
| TC-1 | AC1 | unit | `tenant_domains` has `acme.iotcloud.com` | Host `ACME.iotcloud.com:443` | Resolves acme |
| TC-2 | AC1 | unit | Same | Host `evil.acme.iotcloud.com`, `acme.iotcloud.com.evil.net`, `acme..iotcloud.com` | 404 |
| TC-3 | AC6 | integration | Trusted proxy CIDR set | `X-Forwarded-Host: beta.iotcloud.com` from untrusted peer | Header ignored |
| TC-4 | AC2 | e2e | Logged-in user, member of A only | GET protected route on B host | 403 |
| TC-5 | AC3 | e2e | Member of A with cached context | Admin suspends membership; wait ≤ 60 s | 403 |
| TC-6 | AC4 | e2e | User member of A and B | Calls on both hosts with same session | Both succeed, each scoped to its tenant |
| TC-7 | AC5 | e2e | Member of A | POST with `tenant_id = B` in body | Resource created in A or 400; never in B |
| TC-8 | AC8 | unit | Token with `tenant_id` claim | Login callback | Claim ignored; session has `userId` only |
| TC-9 | AC7 | e2e | Tenant with SSO config | GET bootstrap | Only name, logo, colours, login methods |
| TC-10 | AC2 | integration | Memberships for A and B | Query memberships with context A | Only A's rows |
