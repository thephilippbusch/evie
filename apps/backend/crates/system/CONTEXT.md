# system

What the backend tells about itself rather than about evie's users: for now, the version it runs. It owns no data. The health service, which reports whether PostgreSQL answers, is infrastructure in the app crate, not part of this context.

## Glossary

| Term        | Meaning                                                                     |
| ----------- | --------------------------------------------------------------------------- |
| **ping**    | a call that checks the backend answers and returns its version              |
| **version** | the backend's release version, such as `0.2.0`, set when the backend starts |
