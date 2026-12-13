import { Button } from "@evie/ui/button";
import { A, type RouteSectionProps } from "@solidjs/router";
import { Suspense } from "solid-js";
import { LanguageSwitcher } from "~/components/shell/LanguageSwitcher";

/** The layout around every page: a sticky header and a centred, mobile-first main column. */
export const AppShell = (props: RouteSectionProps) => (
  <div class="flex min-h-dvh flex-col pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)]">
    <header class="sticky top-0 z-10 border-b bg-background/90 pt-[env(safe-area-inset-top)] backdrop-blur">
      <div class="mx-auto flex min-h-14 w-full max-w-screen-md items-center justify-between gap-4 px-4 sm:px-6">
        {/* The brand name is the same in every language, so it isn't in the dictionaries. */}
        <Button as={A} href="/" variant="link" class="px-0 font-semibold text-xl tracking-tight">
          evie
        </Button>
        <LanguageSwitcher />
      </div>
    </header>
    <main class="mx-auto w-full max-w-screen-md flex-1 px-4 py-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:px-6 sm:py-10">
      <Suspense>{props.children}</Suspense>
    </main>
  </div>
);
