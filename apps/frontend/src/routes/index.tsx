import { createAsync, type RouteDefinition } from "@solidjs/router";
import { Show } from "solid-js";
import { PingStatus } from "~/components/ping/PingStatus";
import { getPing } from "~/server/system/adapters/functions/getPing";

export const route = { preload: () => getPing() } satisfies RouteDefinition;

const Home = () => {
  const ping = createAsync(() => getPing());
  return <Show when={ping()}>{(view) => <PingStatus view={view()} />}</Show>;
};

export default Home;
