// Tests the Biome plugins in biome/plugins/ that check the BFF's layers, and the
// per-context override that keeps contexts apart: each case lints one file in
// a copy of the repository's Biome configuration.

import { afterEach, describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createTempRepo, REPO_ROOT, removeTempDirs, run } from "./test-repo";

afterEach(removeTempDirs);

const SRC = "apps/frontend/src";
const SERVER = `${SRC}/server`;
const BIOME = join(REPO_ROOT, "node_modules/.bin/biome");

/** The override the clean-architecture skill adds for each BFF context, here for `events`. */
const eventsOverride = {
  includes: [`${SERVER}/events/**`],
  linter: {
    rules: {
      style: {
        noRestrictedImports: {
          level: "error",
          options: {
            patterns: [
              {
                group: [
                  "~/server/*/**",
                  "!~/server/events/**",
                  "!~/server/kernel/**",
                  "!~/server/platform/**",
                ],
                message: "Contexts talk only through ports.",
              },
            ],
          },
        },
      },
    },
  },
};

type Diagnostic = { readonly category: string; readonly message: string };
type Report = { readonly diagnostics: ReadonlyArray<Diagnostic> };

/** The architecture messages Biome reports for one file that holds `source`. */
const lint = (path: string, source: string): string[] => {
  const repo = createTempRepo();
  const config = JSON.parse(readFileSync(join(REPO_ROOT, "biome.json"), "utf8"));
  config.$schema = undefined;
  config.overrides = [...(config.overrides ?? []), eventsOverride];
  repo.write("biome.json", JSON.stringify(config));
  for (const plugin of readdirSync(join(REPO_ROOT, "biome/plugins"))) {
    repo.copy(join(REPO_ROOT, "biome/plugins", plugin), `biome/plugins/${plugin}`);
  }
  repo.write(path, `${source}\n`);
  const output = run([BIOME, "lint", "--reporter=json", "--max-diagnostics=none", path], {
    cwd: repo.path,
  });
  const report: Report = JSON.parse(output.stdout);
  return report.diagnostics
    .filter((d) => d.category === "plugin" || d.category === "lint/style/noRestrictedImports")
    .map((d) => d.message);
};

const expectAllowed = (path: string, source: string) => expect(lint(path, source)).toEqual([]);

const expectDenied = (path: string, source: string, message: string) =>
  expect(lint(path, source)).toEqual([expect.stringContaining(message)]);

describe("every frontend file", () => {
  test("imports across folders with `~/`, never `../`", () => {
    expectDenied(`${SRC}/components/a.ts`, 'export { b } from "../b";', "never `../`");
    expectAllowed(`${SRC}/components/a.ts`, 'export { b } from "./b";');
  });
});

describe("the domain layer", () => {
  const path = `${SERVER}/events/domain/a.ts`;
  const message = "The domain layer imports only";

  test.each([
    'import { Effect } from "effect";',
    'import { Schema } from "effect/Schema";',
    'import { b } from "./b";',
    'import type { UserId } from "~/server/kernel/ids";',
    'import { Event } from "~/server/events/domain/event";',
  ])("may %s", (source) => expectAllowed(path, source));

  test.each([
    'import { useCase } from "~/server/events/application/useCase";',
    'import type { Client } from "~/server/events/adapters/backend/client";',
    'import { create } from "@evie/proto/evie/ping/v1/ping_pb";',
    'import "~/server/platform/setup";',
    'const m = await import("~/server/platform/lazy");',
    'export { q } from "~/server/platform/q";',
    'export * from "~/server/platform/all";',
    'export type { R } from "~/server/events/application/r";',
  ])("may not %s", (source) => expectDenied(path, source, message));

  test("allows `bun:test` in tests", () =>
    expectAllowed(`${SERVER}/events/domain/a.test.ts`, 'import { test } from "bun:test";'));
});

describe("the application layer", () => {
  const path = `${SERVER}/events/application/a.ts`;

  test.each([
    'import { Event } from "~/server/events/domain/event";',
    'import type { Port } from "~/server/events/application/ports/port";',
  ])("may %s", (source) => expectAllowed(path, source));

  test.each([
    'import { live } from "~/server/events/adapters/backend/live";',
    'import { callBackend } from "~/server/platform/callBackend";',
    'import { ConnectError } from "@connectrpc/connect";',
  ])("may not %s", (source) => expectDenied(path, source, "The application layer imports only"));
});

describe("the kernel", () => {
  test("imports only effect and the kernel", () => {
    expectAllowed(`${SERVER}/kernel/ids.ts`, 'import { Schema } from "effect";');
    expectDenied(
      `${SERVER}/kernel/ids.ts`,
      'import { Event } from "~/server/events/domain/event";',
      "The kernel imports only",
    );
  });
});

describe("platform/", () => {
  const path = `${SERVER}/platform/transport.ts`;

  test.each([
    'import { createClient } from "@connectrpc/connect";',
    'import type { UserId } from "~/server/kernel/ids";',
  ])("may %s", (source) => expectAllowed(path, source));

  test.each([
    'import { useCase } from "~/server/events/application/useCase";',
    'import { appRuntime } from "~/server/runtime";',
  ])("may not %s", (source) => expectDenied(path, source, "`platform/` never imports a context"));
});

describe("server code", () => {
  test("never imports the UI", () =>
    expectDenied(
      `${SERVER}/events/adapters/functions/getEvent.ts`,
      'import { EventCard } from "~/components/events/EventCard";',
      "Server code never imports the UI.",
    ));

  test("in adapters may use the platform and gRPC", () =>
    expectAllowed(
      `${SERVER}/events/adapters/backend/client.ts`,
      [
        'import { createClient } from "@connectrpc/connect";',
        'import { EventService } from "@evie/proto/evie/events/v1/events_pb";',
        'import { callBackend } from "~/server/platform/callBackend";',
        'import type { Port } from "~/server/events/application/ports/port";',
      ].join("\n"),
    ));
});

describe("bounded contexts", () => {
  test.each([`${SERVER}/events/domain/a.ts`, `${SERVER}/events/adapters/backend/a.ts`])(
    "%s may not import another context",
    (path) =>
      expectDenied(path, 'import { Ride } from "~/server/rides/domain/ride";', "through ports"),
  );

  test("may import their own code, the kernel and the platform", () =>
    expectAllowed(
      `${SERVER}/events/adapters/backend/a.ts`,
      [
        'import { Event } from "~/server/events/domain/event";',
        'import type { UserId } from "~/server/kernel/ids";',
        'import { callBackend } from "~/server/platform/callBackend";',
      ].join("\n"),
    ));
});

describe("the UI", () => {
  const path = `${SRC}/components/events/EventCard.tsx`;

  test.each([
    'import { getEvent } from "~/server/events/adapters/functions/getEvent";',
    'import type { EventResult } from "~/server/events/application/ports/getEvent";',
    'import type { UserId } from "~/server/kernel/ids";',
    'import { Card } from "@evie/ui/card";',
  ])("may %s", (source) => expectAllowed(path, source));

  test.each([
    'import { live } from "~/server/events/adapters/backend/live";',
    'import { appRuntime } from "~/server/runtime";',
    'import type { PingView } from "~/server/services/ping/pingView";',
  ])("may not %s", (source) =>
    expectDenied(path, source, "The UI imports from `src/server/` only"),
  );

  test.each([
    'import { create } from "@evie/proto/evie/ping/v1/ping_pb";',
    'import { createClient } from "@connectrpc/connect";',
  ])("never talks gRPC: %s", (source) =>
    expectDenied(path, source, "The browser never talks gRPC"),
  );
});

describe("routes", () => {
  const path = `${SRC}/routes/api/v1/events.ts`;

  test.each([
    'import { getEventApi } from "~/server/events/adapters/http/getEventApi";',
    'import { appRuntime } from "~/server/runtime";',
    'import { getEvent } from "~/server/events/adapters/functions/getEvent";',
    'import type { EventResult } from "~/server/events/application/ports/getEvent";',
  ])("may %s", (source) => expectAllowed(path, source));

  test.each([
    'import { live } from "~/server/events/adapters/backend/live";',
    'import { Event } from "~/server/events/domain/event";',
    'import { pingApi } from "~/server/api/ping/pingApi";',
  ])("may not %s", (source) => expectDenied(path, source, "Routes import from `src/server/` only"));

  test("never talk gRPC", () =>
    expectDenied(
      path,
      'import { createClient } from "@connectrpc/connect";',
      "The browser never talks gRPC",
    ));
});
