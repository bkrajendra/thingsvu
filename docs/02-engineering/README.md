# Engineering standards

Mandatory for every change. Read the files relevant to your task before writing code.

| Document | Read when |
|---|---|
| [coding-standards](coding-standards.md) | Always (includes error handling) |
| [repository-structure](repository-structure.md) | Adding a package, app or folder |
| [api-guidelines](api-guidelines.md) | Touching REST endpoints (includes error format) |
| [database-guidelines](database-guidelines.md) | Touching schema, queries or transactions |
| [event-driven-design](event-driven-design.md) | Touching NATS, outbox, adapters or consumers |
| [logging-and-observability](logging-and-observability.md) | Always for new process roles; logging changes |
| [security-guidelines](security-guidelines.md) | Always |
| [testing-strategy](testing-strategy.md) | Always |
| [versioning-and-release](versioning-and-release.md) | Changing contracts, CI or release |

Error handling is covered in coding-standards and api-guidelines rather than a separate file, to keep one source for each rule.
