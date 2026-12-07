# ThingsVU documentation

This folder is the source of truth for humans and coding agents. Start with [`../AGENTS.md`](../AGENTS.md) if you are an agent.

| Layer | Folder | Answers |
|---|---|---|
| Product | [`00-product/`](00-product/) | What are we building and why? |
| Architecture | [`01-architecture/`](01-architecture/) | How is the system designed? |
| Engineering standards | [`02-engineering/`](02-engineering/) | How must the code be written? |
| Domain | [`03-domain/`](03-domain/) | What are the business rules of each domain? |
| Contracts | [`04-contracts/`](04-contracts/) | What exactly crosses a boundary (API, events, device protocol, DB policy)? |
| Features | [`05-features/`](05-features/) | What are we building next, in what order, and how is it verified? |
| Decisions | [`06-decisions/`](06-decisions/) | Why did we choose this technology or approach? |
| Operations | [`07-operations/`](07-operations/) | How do we run, deploy, back up and debug it? |
| Templates | [`templates/`](templates/) | Starting points for new specs, designs, plans, tasks and ADRs |
| Archive | [`archive/`](archive/) | Superseded source documents (read-only) |

## Rules

- One responsibility per document. If you need to say the same thing twice, link instead.
- Documents carry a status line: `Draft`, `Accepted`, `Superseded`.
- Precedence when documents disagree: accepted ADR > contracts > architecture > domain > feature docs > archive.
- Create a document when its concern exists in the code or the next feature needs it. Do not create empty placeholders.
- Diagrams are Mermaid, inline in the document that owns them.
- Product name is ThingsVU. Example domains use `iotcloud.com` until the production domain is fixed.
