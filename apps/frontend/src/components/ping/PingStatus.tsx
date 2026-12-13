import { Card, CardDescription, CardHeader, CardTitle } from "@evie/ui/card";
import { useI18n } from "~/i18n/I18nProvider";
import type { PingView } from "~/server/services/ping/pingView";

type PingStatusProps = {
  readonly view: PingView;
};

/** Shows the backend's version, or that the backend can't be reached. */
export const PingStatus = (props: PingStatusProps) => {
  const { t } = useI18n();
  const description = () => {
    const view = props.view;
    switch (view._tag) {
      case "Reachable":
        return <CardDescription>{t("ping.version", view.version)}</CardDescription>;
      case "Unreachable":
        // A status role, so screen readers announce the outage.
        return <CardDescription role="status">{t("ping.unreachable")}</CardDescription>;
      default:
        return view satisfies never;
    }
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle as="h1">{t("ping.title")}</CardTitle>
        {description()}
      </CardHeader>
    </Card>
  );
};
