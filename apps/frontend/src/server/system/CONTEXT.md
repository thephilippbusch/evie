# system

What the BFF knows about evie itself rather than about its users: whether the backend answers, and which version it runs. It owns no data; the page and `GET /api/v1/ping` show the result.

## Glossary

| Term            | Meaning                                                                  |
| --------------- | ------------------------------------------------------------------------ |
| **ping**        | one call that checks the backend answers and returns its version         |
| **version**     | the backend's release version, such as `0.2.0`                           |
| **reachable**   | the backend answered the ping                                            |
| **unreachable** | the backend can't be reached or didn't answer in time; not an error page |
