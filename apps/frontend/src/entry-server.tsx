// @refresh reload
import { createHandler, StartServer } from "@solidjs/start/server";
import { readInitialLocale } from "~/i18n/initialLocale";

export default createHandler(() => (
  <StartServer
    document={({ assets, children, scripts }) => (
      <html lang={readInitialLocale()}>
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
          <meta name="color-scheme" content="light dark" />
          <link rel="icon" href="/favicon.ico" />
          {assets}
        </head>
        <body>
          <div id="app">{children}</div>
          {scripts}
        </body>
      </html>
    )}
  />
));
