import "@evie/ui/styles.css";
import { Router } from "@solidjs/router";
import { FileRoutes } from "@solidjs/start/router";
import { I18nProvider } from "~/i18n/I18nProvider";
import { readInitialLocale } from "~/i18n/initialLocale";
import { AppShell } from "~/layouts/AppShell";

const App = () => (
  <I18nProvider initialLocale={readInitialLocale()}>
    <Router root={AppShell}>
      <FileRoutes />
    </Router>
  </I18nProvider>
);

export default App;
