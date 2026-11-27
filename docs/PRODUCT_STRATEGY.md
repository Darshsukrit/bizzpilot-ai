# Product strategy and scope

Status: proposed product design. Source of requirements: the user-provided master charter. No market research results, customers, revenue, willingness-to-pay data, or working product are claimed.

## Product thesis

BizPilot AI helps an owner answer: what happened, what needs attention, why available evidence suggests it happened, and what to investigate next. Its value should come from trustworthy operational records plus private knowledge and governed context, not merely a chat box attached to CRUD screens.

The product is operational decision support. It is not a complete ERP, regulated accounting ledger, tax-compliance system, accountant replacement, banking system, or payment processor. Recommendations are suggestions; users act through authorized application flows.

## Initial customers and jobs

| Segment | Pain hypothesis | Useful outcome | Data needed | Disqualifying pilot needs |
|---|---|---|---|---|
| Small service firm, freelancer or agency | Invoices and follow-ups scattered across spreadsheets/messages | Understand billed vs collected amounts, overdue clients, policy-based follow-up priorities | Clients, service catalog, invoices, manually recorded receipts, expenses, internal procedures | Mandatory tax invoices, complex contracts, multi-currency, payment gateway, refund workflow |
| Single-location retailer | Stock and sales activity difficult to reconcile | Record sale and stock together; show low-stock risks and recorded collections separately | Products, opening stock, sale lines, receipt events, expenses | Fractional stock, multiple locations, regulated inventory, batch/serial tracking, routine returns |

**Recommended first segment (D-010):** small service businesses with simple manual invoice/collection workflows. This tests the attention-to-action hypothesis while avoiding inventory races in the first deployment. It does not remove retail requirements from the shared architecture or claim retail is delivered.

## Positioning and competitor considerations

The charter identifies established billing, inventory, CRM, accounting and suite categories. Do not assume rebuilding them creates a defensible business. This phase makes no current vendor-by-vendor feature or price claims.

Interview against the customer's actual alternatives: their existing suite, spreadsheet, bookkeeper, and messaging reminders. Ask whether BizPilot produces a clearer next action with less effort, not whether an AI demo is interesting. Prefer future imports/integrations when evidence shows re-entry prevents adoption; do not prematurely replace their accounting system.

## Problem-to-value hypotheses

| Hypothesis | Proposed capability | What would count as evidence |
|---|---|---|
| H-01 Owners lose track of outstanding money | Deterministic invoice balances, due dates and follow-up queue | Owner identifies a real overlooked invoice and chooses a useful next action |
| H-02 Operational data lacks an understandable summary | Period-specific sales, billing, collection and expense measures | Owner reconciles figures to records and answers a question faster than current method |
| H-03 Business instructions are fragmented | Private PDF/TXT retrieval with citations | Owner opens the cited passage and confirms it answers the workflow question |
| H-04 Owners repeatedly explain durable preferences | Explicit scoped memory with inspect/correct/forget controls | Preference survives sessions and is used appropriately without private-to-shared leakage |
| H-05 Evidence helps follow-through | Separate facts, hypotheses and suggested actions | Owner performs a valued action; no automated outreach needed |
| H-06 A configured platform fits both templates | Module dependencies and sensible defaults | Two distinct business types configure without code forks |

## Validation protocol

1. Recruit a proposed 5 service and 3 retail discovery interviews; these are targets, not completed interviews. Ask permission before recording.
2. Observe one recent invoice-follow-up or stock-check task using redacted artifacts. Measure current steps and elapsed time where participants consent.
3. Ask what records they can supply, how accurate they are, which data cannot leave their systems, and whether manual entry is acceptable.
4. Demonstrate only with clearly labeled synthetic data until privacy and pilot gates pass. Ask participants to trace a metric and a document citation.
5. In a consented pilot, record baseline, output, actual action, usefulness rating, correction needed and follow-up outcome. Keep participant-identifying notes outside Git; repository summaries must be redacted.
6. Ask about paid continuation or paid setup after value is demonstrated. A compliment is not purchase intent; a price is a hypothesis until behavior supports it.
7. Proposed go/no-go checkpoint: at least 3 service participants repeatedly use the same workflow, 2 complete a valued action, and at least 1 explicitly agrees to a paid next step. If unmet, revise the workflow before expanding scope. Do not treat a small sample as market proof.

Track evidence as observed / participant-reported / assumption, with date, consent scope and next experiment. Pricing, margins and forecasts remain unmodeled until costs and demand are observed.

## Initial scope and configuration

Level 1: retail/service template, supported modules, workspace profile, one currency, timezone, bounded categories/thresholds and allowlisted dashboard widgets. Core auth/membership/audit cannot be disabled. A module switch cannot add permissions or hide obligations.

Retail: catalog, whole-unit stock, sales, receipt events, expenses, customers/suppliers, low-stock and product activity. Service: clients, service catalog, draft/issued operational invoices, partial receipts, expenses, overdue queue. Shared: configuration, contacts, dashboards, documents, memory, assistant, audit and internal attention items.

Scope limits proposed for approval: no tax computation, formal tax-compliant invoice claims, historical imports, bank reconciliation, credit notes, real returns/refunds, FX, warehouses, automatic communications or external transfers. Incorrect entries have controlled reversals/voids, not a substitute refund mechanism.

## Evolution triggered by evidence

| Later capability | Evidence needed before design/approval |
|---|---|
| Level 2 custom fields and terminology | Repeated essential fields across several paying pilots, with validation/reporting semantics |
| Data imports/integrations | Manual entry is the observed adoption blocker; source mapping and reconciliation are feasible |
| Additional templates | Repeated workflow and data requirements beyond the two templates |
| Advanced reports/forecasting | Sufficient clean history and a measurable decision improvement against baseline |
| Scheduled briefings/research | Owners repeatedly request periodic output; consent, source boundaries and budgets are defined |
| Approved AI writes | Read-only tools validated, user demand, confirmation UX, rollback and authorization tests |
| Workflow automation | Repeated stable rules, audited action semantics, external consent and failure recovery |
| Advanced organizational permissions | Demonstrated confidential subteams or delegated responsibilities; reviewed migration from shared access |
| Subscription billing | Validated paid continuation and support model; payment processing remains external |

See [FEATURES_AND_ACCEPTANCE.md](FEATURES_AND_ACCEPTANCE.md), [14_DAY_ROADMAP.md](14_DAY_ROADMAP.md) and [DECISIONS.md](DECISIONS.md). Expansion requires approval, not an agent's initiative.
