import { createAsync, type RouteDefinition } from "@solidjs/router";
import { Show } from "solid-js";
import { PingStatus } from "~/components/ping/PingStatus";
import { pingStatusTexts } from "~/components/ping/pingStatusTexts";
import { getPing } from "~/server/system/adapters/functions/getPing";

export const route = { preload: () => getPing() } satisfies RouteDefinition;

// Renders `en` until #31 adds locale detection.
const Home = () => {
  const ping = createAsync(() => getPing());
  return (
    <Show when={ping()}>{(view) => <PingStatus view={view()} texts={pingStatusTexts.en} />}</Show>
  );
};

export default Home;
