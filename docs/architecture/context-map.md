# Context map

evie's bounded contexts in the backend: what each one owns, its draft language, and how they relate. Each context becomes a crate in `apps/backend/crates/` with the first feature that needs it. Draw and change boundaries with [domain-boundaries.md](domain-boundaries.md); [ADR 0002](../adr/0002-bounded-contexts.md) records why evie splits into contexts.

Status: draft. The contexts follow the milestones up to v2. Only `system` exists in code yet.

## Contexts

| Context          | Owns                                                                                    | Milestone |
| ---------------- | --------------------------------------------------------------------------------------- | --------- |
| `system`         | what the backend tells about itself, such as its version; no data                       | v0.3      |
| `accounts`       | the profile of a user: name, avatar, locale, contact email, host location               | v0.3      |
| `households`     | households, membership, invitations to a household, managed profiles and their claiming | v0.5      |
| `contacts`       | contact requests, the contact list, blocking, requests to unregistered emails           | v0.5      |
| `events`         | events, their activities, roles (organizer, co-organizer, host) and lifecycle           | v0.6      |
| `notifications`  | the outbox, delivery per channel (email, web push, inbox), preferences                  | v0.6      |
| `attendance`     | invitations to an event, responses (RSVP), activity choices, participation for others   | v0.7      |
| `accommodations` | places to sleep: units, nightly availability, external tips, requests, assignments      | v1        |
| `rides`          | ride requests, drivers who accept them, pick-up and drop-off                            | v2        |

The shared kernel (`backend-core`) holds what all of them use: `UserId`, the `Actor` (who acts, and for whom), and time.

Sign-up, sign-in and sessions are not a context. BetterAuth handles them in the BFF, in the `auth` schema, as infrastructure in `platform/auth`. The BFF's `accounts` context reads the session to tell the pages who is signed in. The backend receives the verified `UserId` and stores it as an opaque value.

## Language

Each context keeps its language in its own `CONTEXT.md`, next to its code (see the [template](../templates/context.md)). Until a context exists in code, this table holds its draft words, with the meaning they have there. Creating a context moves its words into its `CONTEXT.md`, and its row here becomes a link to that file. A word that means something else in another context is listed in both.

| Context          | Words                                                                                                                                                                                                                            |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `system`         | [CONTEXT.md](../../apps/backend/crates/system/CONTEXT.md)                                                                                                                                                                        |
| `accounts`       | **user** (a person with an account), **profile**, **locale**, **host location** (where a user can host people)                                                                                                                   |
| `households`     | **household**, **member**, **household invitation**, **managed profile** (a person without an account, managed by a member), **claim** (a new account takes over a managed profile)                                              |
| `contacts`       | **contact**, **contact request**, **block**, **visibility**                                                                                                                                                                      |
| `events`         | **event**, **activity**, **location** (of an activity: address, online or to be decided), **organizer**, **co-organizer**, **host**, **draft**, **published**, **cancelled**, **past**, **attendance default**                   |
| `attendance`     | **invitation** (to an event), **invitee**, **response** (yes, no, maybe), **activity choice**, **participant** (a person or a managed profile), **headcount**                                                                    |
| `notifications`  | **notification**, **channel**, **outbox**, **delivery**, **preference**, **inbox**                                                                                                                                               |
| `accommodations` | **unit** (a bookable place to sleep), **capacity**, **night**, **availability**, **tip** (a place that can't be booked), **request**, **assignment**, **booking mode**, **stay**, **host address** (copied from a host location) |
| `rides`          | **ride request**, **pick-up**, **drop-off**, **driver**, **accepted ride**                                                                                                                                                       |

"Invitation" means two things: `households` invites to a household, `attendance` to an event. Each context uses its qualified word.

## Relations

Upstream contexts serve the downstream ones through their inbound ports. A downstream context declares a driven port for what it needs, and an adapter in the backend app crate implements it. No context imports another.

| Downstream       | Needs from                         | For                                                                                              |
| ---------------- | ---------------------------------- | ------------------------------------------------------------------------------------------------ |
| `households`     | `accounts`                         | the account that claims a managed profile                                                        |
| `contacts`       | `accounts`                         | the account behind an email; profile data whose visibility follows contact status                |
| `events`         | `households`                       | whether the actor may act for someone (act-on-behalf check)                                      |
| `attendance`     | `events`, `households`, `contacts` | event dates, activities and defaults; household members and managed profiles; contacts to invite |
| `accommodations` | `events`, `attendance`, `accounts` | event nights and hosts; who attends; the host location, copied as the unit's address             |
| `rides`          | `events`, `attendance`             | activity places and times; who attends                                                           |
| every context    | `notifications`                    | sending a notification                                                                           |

Act-on-behalf: the `Actor` in the kernel names who acts and for whom. `households` decides whether that is allowed. Every context that accepts an `Actor` checks it through a driven port backed by `households`, and records both people.

Copies instead of references: `accommodations` copies a host location from `accounts` when a unit uses it. The copy does not follow later changes to the profile.

## Open questions

- **Outbox ownership.** A notification must be enqueued in the same transaction as the change that causes it (v0.6). Either each sending context writes to an outbox table it owns and `notifications` reads them, or `notifications` owns one outbox that senders write through a shared transaction. Decide with the first notification, and record the choice in an ADR.

## BFF contexts

The BFF cuts its contexts by what its clients need, not by the backend's contexts. A BFF context may call several backend contexts, such as an event page that combines `events`, `attendance` and `accommodations`. Its domain layer holds the orchestration entities of that view, never copies of backend entities.

| BFF context | Calls backend contexts | For                                                                                   | Language                                                         |
| ----------- | ---------------------- | ------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `system`    | `system`               | the ping page and `GET /api/v1/ping`: the backend's version, or that it's unreachable | [CONTEXT.md](../../apps/frontend/src/server/system/CONTEXT.md)   |
| `accounts`  | none yet               | the current user from the BetterAuth session, for the app shell and the sign-in pages | [CONTEXT.md](../../apps/frontend/src/server/accounts/CONTEXT.md) |
