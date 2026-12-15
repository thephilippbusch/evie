---
name: typescript-conventions
description: Sets evie's TypeScript conventions that the linter and formatter don't enforce, for structure, naming, types and tests with bun, each with an example. Use when writing or reviewing TypeScript code, or adding a module, component, type or test.
---

# TypeScript conventions

Rules the TypeScript compiler, linter and formatter don't check. For everything else, follow their output.
Stack-specific patterns belong to their own skills: Effect services, layers, `Config`, `Schema` and errors in `effect-service`, components in `ui-component`, backend calls in `grpc-e2e`.

| Read                                               | When you                                             |
| -------------------------------------------------- | ---------------------------------------------------- |
| [references/structure.md](references/structure.md) | add a file or folder, or decide what to export       |
| [references/naming.md](references/naming.md)       | name a file, type, function, variable or constant    |
| [references/types.md](references/types.md)         | model data, handle a union or take in external input |
| [references/testing.md](references/testing.md)     | add or run a test                                    |

## Structure

- An app's `src/` splits by role first: `server/` for all logic, the UI by Solid concept (`components/`, `layouts/`, `stores/`, `contexts/`, `primitives/`), helpers in `utils/`, `i18n/` for the texts, and `routes/` for routing. `server/` splits by bounded context, then layer, as the `clean-architecture` skill lays out: `server/events/application/`. The UI folders split by feature: `components/events/`.
- The UI holds as little logic as possible. Routes stay thin: they load data from server functions and pass it to components as props. Components and layouts import from `server/` only with `import type`.
- A role folder holds only its role: no helpers in `components/` or `stores/`. Helpers go in `src/utils/`, by feature where they have one, such as `utils/auth/`. A module that only one folder uses can sit next to it in a role subfolder, such as `components/events/utils/`, but `utils/` never holds components, stores or validators.
- One concept per module: a file exports one main thing plus its own types. A second concept gets its own file.
- Write functions and components as `const` arrow functions, not `function` declarations. A route defines its component as a `const` and ends with `export default <Name>;`.
- Named exports only. Default exports only where a framework requires them, such as SolidStart route files.
- No barrel `index.ts` files; import from the file that defines the thing.
- Import across folders with the `~/` alias and within a folder with `./`; never `../`.
- Export only what another module uses.

## Naming

- Files and folders are camelCase: `freePlaces.ts`, `server/eventPage/`. Component files are PascalCase, like the component: `BookingForm.tsx`. Route files are kebab-case, because they name URLs: `routes/my-events.tsx`. So are repository scripts in `scripts/`, named like their bash script or task. Biome checks it.
- Types and components are PascalCase; functions, variables and parameters camelCase.
- Module-level primitive constants are UPPER_SNAKE_CASE; objects, arrays and functions stay camelCase.
- Acronyms are words: `eventId`, `IcsExport`, not `eventID`, `ICSExport`.
- Functions start with a verb (`createBooking`); booleans read as a question (`isFull`, `canBook`).
- No type prefixes or suffixes: `Booking`, not `IBooking`, `TBooking` or `BookingType`.

## Types

- Use `type` for object shapes; `interface` only when it must be extended or merged.
- Use string literal unions, not `enum`.
- Model variants as a discriminated union on `_tag`, as Effect does, not as optional fields.
- Close every `switch` over a union with `default: return value satisfies never;`.
- Never cast external data with `as`; decode it with `Schema` where it enters. `as const` is fine.
- Treat data as immutable: `readonly` fields and `ReadonlyArray`; return new values instead of mutating arguments.

## Testing

- Use `bun test` with imports from `bun:test`.
- A test file sits next to its source: `freePlaces.ts` and `freePlaces.test.ts`.
- `describe` names the unit; `test` states the behaviour as a sentence. Use `test`, not `it`.
- Test through a module's exports; don't export internals for a test.
- Don't `mock.module` your own code; pass the dependency in instead.
- Run tests with `moon run <project>:test`; add `-- -t "<name>"` for one test. Use the `moon-run` skill.
