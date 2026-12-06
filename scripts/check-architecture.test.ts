import { afterEach, describe, expect, test } from "bun:test";
import { join } from "node:path";
import {
  type CargoMetadata,
  checkBackend,
  checkCargoMetadata,
  checkFrontend,
  checkRustSources,
  parseCargoMetadata,
  parseImports,
} from "./check-architecture";
import {
  createTempRepo,
  REPO_ROOT,
  removeTempDirs,
  run,
  SCRIPTS_DIR,
  type TempRepo,
} from "./test-repo";

afterEach(removeTempDirs);

const SERVER = "apps/frontend/src/server";

/** The messages the check reports for one frontend file. */
const frontendProblems = (files: Readonly<Record<string, string>>, path: string): string[] => {
  const repo = createTempRepo();
  for (const [file, content] of Object.entries(files)) repo.write(file, content);
  return checkFrontend(repo.path)
    .filter((problem) => problem.path === path)
    .map((problem) => problem.message);
};

const expectAllowed = (path: string, source: string) =>
  expect(frontendProblems({ [path]: source }, path)).toEqual([]);

const expectDenied = (path: string, source: string, message: string) =>
  expect(frontendProblems({ [path]: source }, path)).toEqual([expect.stringContaining(message)]);

describe("parseImports", () => {
  test("finds static, re-exported, side-effect and dynamic imports", () => {
    const source = [
      'import { a } from "./a";',
      'export { b } from "~/b";',
      'import "./side";',
      'const c = await import("./c");',
    ].join("\n");

    expect(parseImports(source).map((entry) => [entry.specifier, entry.line])).toEqual([
      ["./a", 1],
      ["~/b", 2],
      ["./side", 3],
      ["./c", 4],
    ]);
  });

  test("tells type-only imports from value imports", () => {
    const source = [
      'import type { A } from "./a";',
      'import { type B, type C } from "./b";',
      'import { type D, e } from "./d";',
      'import F from "./f";',
    ].join("\n");

    expect(parseImports(source).map((entry) => entry.typeOnly)).toEqual([true, true, false, false]);
  });

  test("ignores imports in comments", () => {
    const source = '// import { a } from "./a";\n/* import "./b"; */\nconst url = "https://x";';

    expect(parseImports(source)).toEqual([]);
  });
});

describe("checkFrontend", () => {
  test("lets the domain import its own domain, the kernel and effect", () => {
    expectAllowed(
      `${SERVER}/events/domain/eventOverview.ts`,
      'import { Schema } from "effect";\nimport { UserId } from "~/server/kernel/ids";\nimport { x } from "./rules";',
    );
  });

  test("rejects a domain that imports its application layer", () => {
    expectDenied(
      `${SERVER}/events/domain/eventOverview.ts`,
      'import { CreateEventUseCase } from "~/server/events/application/ports/createEvent";',
      "dependencies point inwards only",
    );
  });

  test("rejects an application layer that imports protobuf code", () => {
    expectDenied(
      `${SERVER}/events/application/createEvent.ts`,
      'import { EventService } from "@evie/proto/evie/events/v1/events_pb";',
      "`@evie/proto`",
    );
  });

  test("rejects an application layer that imports an adapter or the platform", () => {
    const path = `${SERVER}/events/application/createEvent.ts`;
    const source =
      'import { eventsBackendGrpc } from "~/server/events/adapters/backend/eventsBackendGrpc";\nimport { callBackend } from "~/server/platform/callBackend";';

    expect(frontendProblems({ [path]: source }, path)).toHaveLength(2);
  });

  test("lets application tests use bun:test", () => {
    expectAllowed(
      `${SERVER}/events/application/createEvent.test.ts`,
      'import { test } from "bun:test";',
    );
  });

  test("lets adapters import their context, the platform, the kernel and packages", () => {
    expectAllowed(
      `${SERVER}/events/adapters/backend/eventsBackendGrpc.ts`,
      [
        'import { createClient } from "@connectrpc/connect";',
        'import { EventsBackend } from "~/server/events/application/ports/eventsBackend";',
        'import { callBackend } from "~/server/platform/callBackend";',
        'import { appRuntime } from "~/server/runtime";',
      ].join("\n"),
    );
  });

  test("rejects an import from another context", () => {
    expectDenied(
      `${SERVER}/events/adapters/backend/stays.ts`,
      'import { Stay } from "~/server/stays/application/ports/getStay";',
      "contexts talk only through ports",
    );
  });

  test("rejects a relative import into another context", () => {
    expectDenied(
      `${SERVER}/events/application/createEvent.ts`,
      'import { Stay } from "../../stays/domain/stay";',
      "contexts talk only through ports",
    );
  });

  test("keeps the kernel free of other server code", () => {
    expectDenied(
      `${SERVER}/kernel/errors.ts`,
      'import { callBackend } from "~/server/platform/callBackend";',
      "dependencies point inwards only",
    );
  });

  test("keeps the platform free of contexts", () => {
    expectDenied(
      `${SERVER}/platform/apiResponse.ts`,
      'import { x } from "~/server/events/application/ports/createEvent";',
      "dependencies point inwards only",
    );
  });

  test("rejects server code that imports the UI", () => {
    expectDenied(
      `${SERVER}/events/adapters/functions/createEvent.ts`,
      'import { EventCard } from "~/components/events/EventCard";',
      "server code never does",
    );
  });

  test("lets a page call a server function, and an API route run an HTTP adapter", () => {
    expectAllowed(
      "apps/frontend/src/routes/events.tsx",
      'import { createEvent } from "~/server/events/adapters/functions/createEvent";',
    );
    expectAllowed(
      "apps/frontend/src/routes/api/v1/events.ts",
      'import { createEventApi } from "~/server/events/adapters/http/createEventApi";\nimport { appRuntime } from "~/server/runtime";',
    );
  });

  test("lets components import result types, but not values", () => {
    const path = "apps/frontend/src/components/events/EventCard.tsx";

    expectAllowed(
      path,
      'import type { CreateEventResult } from "~/server/events/application/ports/createEvent";',
    );
    expectDenied(
      path,
      'import { CreateEventCommand } from "~/server/events/application/ports/createEvent";',
      "only types",
    );
  });

  test("rejects a component that runs an HTTP adapter", () => {
    expectDenied(
      "apps/frontend/src/components/events/EventCard.tsx",
      'import { createEventApi } from "~/server/events/adapters/http/createEventApi";',
      "the UI calls server functions",
    );
  });

  test("rejects gRPC packages in the UI", () => {
    expectDenied(
      "apps/frontend/src/components/events/EventCard.tsx",
      'import { createClient } from "@connectrpc/connect";',
      "the browser never talks gRPC",
    );
  });

  test("rejects files outside a layer", () => {
    expectDenied(`${SERVER}/events/helpers.ts`, "export const x = 1;", "sits outside a layer");
    expectDenied(`${SERVER}/helpers.ts`, "export const x = 1;", "sits directly in `src/server/`");
  });

  test("skips the legacy layout", () => {
    expectAllowed(
      `${SERVER}/services/ping/pingClient.ts`,
      'import { PingService } from "@evie/proto/evie/ping/v1/ping_pb";\nimport { x } from "~/components/ping/PingStatus";',
    );
  });
});

describe("checkCargoMetadata", () => {
  const ROOT = "/repo";

  const metadata = (
    name: string,
    crate: string,
    dependencies: CargoMetadata["packages"][number]["dependencies"],
  ): CargoMetadata => ({
    packages: [
      { name, manifest_path: `${ROOT}/apps/backend/crates/${crate}/Cargo.toml`, dependencies },
    ],
  });

  test("lets a context crate depend on the kernel and plain libraries", () => {
    const problems = checkCargoMetadata(
      ROOT,
      metadata("backend-events", "events", [
        { name: "backend-core", kind: null, path: `${ROOT}/apps/backend/crates/core` },
        { name: "thiserror", kind: null },
        { name: "tokio", kind: "dev" },
      ]),
    );

    expect(problems).toEqual([]);
  });

  test("rejects infrastructure crates outside the dev-dependencies", () => {
    const problems = checkCargoMetadata(
      ROOT,
      metadata("backend-events", "events", [
        { name: "sea-orm", kind: null },
        { name: "tonic", kind: "build" },
      ]),
    );

    expect(problems.map((problem) => problem.message)).toEqual([
      expect.stringContaining("`sea-orm`, an infrastructure crate"),
      expect.stringContaining("`tonic`, an infrastructure crate"),
    ]);
  });

  test("rejects a context crate that depends on another context", () => {
    const problems = checkCargoMetadata(
      ROOT,
      metadata("backend-attendance", "attendance", [
        { name: "backend-events", kind: null, path: `${ROOT}/apps/backend/crates/events` },
      ]),
    );

    expect(problems.map((problem) => problem.message)).toEqual([
      expect.stringContaining("depends only on `backend-core`"),
    ]);
  });

  test("rejects a kernel that depends on a workspace crate", () => {
    const problems = checkCargoMetadata(
      ROOT,
      metadata("backend-core", "core", [
        { name: "backend-events", kind: null, path: `${ROOT}/apps/backend/crates/events` },
      ]),
    );

    expect(problems.map((problem) => problem.message)).toEqual([
      expect.stringContaining("the kernel depends on none"),
    ]);
  });

  test("ignores crates outside apps/backend/crates", () => {
    const problems = checkCargoMetadata(ROOT, {
      packages: [
        {
          name: "backend",
          manifest_path: `${ROOT}/apps/backend/Cargo.toml`,
          dependencies: [{ name: "sea-orm", kind: null }],
        },
      ],
    });

    expect(problems).toEqual([]);
  });
});

describe("checkRustSources", () => {
  const createBackend = (): TempRepo => {
    const repo = createTempRepo();
    repo.write("apps/backend/crates/core/src/lib.rs", "pub mod ids;\n");
    repo.write("apps/backend/crates/events/src/lib.rs", "pub mod application;\npub mod domain;\n");
    repo.write("apps/backend/crates/attendance/src/lib.rs", "pub mod domain;\n");
    return repo;
  };

  test("rejects a domain module that uses the application layer", () => {
    const repo = createBackend();
    repo.write(
      "apps/backend/crates/events/src/domain/event.rs",
      "// crate::application is fine in a comment\nuse crate::application::ports::EventRepository;\n",
    );

    expect(checkRustSources(repo.path)).toEqual([
      expect.objectContaining({ path: "apps/backend/crates/events/src/domain/event.rs", line: 2 }),
    ]);
  });

  test("lets the application layer use the domain", () => {
    const repo = createBackend();
    repo.write(
      "apps/backend/crates/events/src/application/create_event.rs",
      "use crate::domain::Event;\n",
    );

    expect(checkRustSources(repo.path)).toEqual([]);
  });

  test("rejects adapters that reach into another context's adapters", () => {
    const repo = createBackend();
    repo.write("apps/backend/src/attendance/events.rs", "use crate::events::grpc::EventsApi;\n");
    repo.write("apps/backend/src/attendance.rs", "mod events;\nuse crate::attendance::events;\n");

    expect(checkRustSources(repo.path).map((problem) => problem.path)).toEqual([
      "apps/backend/src/attendance/events.rs",
    ]);
  });
});

describe("check-architecture.ts", () => {
  test("passes on the repository", () => {
    const output = run(["bun", join(SCRIPTS_DIR, "check-architecture.ts")], { cwd: REPO_ROOT });

    expect(output.stderr).toBe("");
    expect(output.code).toBe(0);
  });

  test("fails with one line per problem", () => {
    const repo = createTempRepo();
    repo.write(
      `${SERVER}/events/application/createEvent.ts`,
      'import { x } from "@evie/proto/x";\n',
    );

    const output = run(["bun", join(SCRIPTS_DIR, "check-architecture.ts")], { cwd: repo.path });

    expect(output.code).toBe(1);
    expect(output.stderr).toContain(
      `${SERVER}/events/application/createEvent.ts:1: imports \`@evie/proto\``,
    );
  });
});

describe("parseImports edge cases", () => {
  test("reports a multi-line import at its first line", () => {
    const source = 'const a = 1;\nimport {\n  b,\n  c,\n} from "./b";';

    expect(parseImports(source)).toEqual([{ specifier: "./b", line: 2, typeOnly: false }]);
  });

  test("keeps an import that follows a URL on the same line", () => {
    const source = 'const url = "https://x"; import { b } from "./b";';

    expect(parseImports(source).map((entry) => entry.specifier)).toEqual(["./b"]);
  });
});

describe("checkFrontend, more rules", () => {
  test("keeps the kernel free of packages other than effect", () => {
    expectDenied(`${SERVER}/kernel/ids.ts`, 'import { v7 } from "uuid";', "uses only `effect`");
  });

  test("lets components take a server function's response type, but not call it", () => {
    const path = "apps/frontend/src/components/events/EventCard.tsx";
    const fn = "~/server/events/adapters/functions/createEvent";

    expectAllowed(path, `import type { CreateEventResponse } from "${fn}";`);
    expectDenied(path, `import { createEvent } from "${fn}";`, "only types");
  });

  test("lets stores call server functions", () => {
    expectAllowed(
      "apps/frontend/src/stores/events.ts",
      'import { createEvent } from "~/server/events/adapters/functions/createEvent";',
    );
  });

  test("keeps the runtime out of components", () => {
    expectDenied(
      "apps/frontend/src/components/events/EventCard.tsx",
      'import { appRuntime } from "~/server/runtime";',
      "the UI calls server functions",
    );
  });
});

describe("checkBackend", () => {
  test("skips cargo while no context crate exists", () => {
    const repo = createTempRepo();

    const problems = checkBackend(repo.path, () => {
      throw new Error("cargo metadata must not run");
    });

    expect(problems).toEqual([]);
  });

  test("joins the Cargo and source checks", () => {
    const repo = createTempRepo();
    repo.write(
      "apps/backend/crates/events/src/domain.rs",
      "use crate::application::ports::EventRepository;\n",
    );
    const metadata: CargoMetadata = {
      packages: [
        {
          name: "backend-events",
          manifest_path: repo.join("apps/backend/crates/events/Cargo.toml"),
          dependencies: [{ name: "sea-orm", kind: null }],
        },
      ],
    };

    const problems = checkBackend(repo.path, () => metadata);

    expect(problems.map((problem) => problem.path)).toEqual([
      "apps/backend/crates/events/Cargo.toml",
      "apps/backend/crates/events/src/domain.rs",
    ]);
  });
});

describe("parseCargoMetadata", () => {
  test("reads the packages and their dependencies", () => {
    const json = JSON.stringify({
      packages: [
        {
          name: "backend-core",
          manifest_path: "/repo/apps/backend/crates/core/Cargo.toml",
          dependencies: [{ name: "thiserror", kind: null, req: "^2" }],
          version: "0.1.0",
        },
      ],
      workspace_members: [],
    });

    expect(parseCargoMetadata(json).packages[0]?.name).toBe("backend-core");
  });

  test("fails with a clear message on an unexpected shape", () => {
    expect(() => parseCargoMetadata('{"packages":[{"name":1}]}')).toThrow("unexpected shape");
  });
});
