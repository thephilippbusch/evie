# Testing

## Unit tests in the module

At the bottom of the file under test, so they can reach private items.

```rust
// crates/accommodations/src/domain/capacity.rs
pub(crate) fn free_places(capacity: u32, booked: u32) -> u32 {
    capacity.saturating_sub(booked)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn free_places_never_goes_below_zero() {
        assert_eq!(free_places(2, 3), 0);
    }
}
```

## Tests per layer

Each layer is tested through its own interface, as `docs/architecture/README.md` lists: domain rules in unit tests, a use case through its inbound port with fake driven ports, a driving adapter with a stub inbound port, a driven adapter against the real technology. The `clean-architecture` skill shows each one.

A fake driven port is a plain struct that implements the port trait in memory:

```rust
// crates/accommodations/src/application/book_unit.rs
#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn execute_rejects_a_full_unit() {
        let units = InMemoryUnits::with_unit(unit_with_capacity(1));
        let book = BookUnit::new(units);
        book.execute(command(1)).await.unwrap();

        let err = book.execute(command(1)).await.unwrap_err();

        assert!(matches!(err, BookUnitError::Rejected(BookingError::UnitFull { .. })));
    }
}
```

## Integration tests in `tests/`

One file per context, `apps/backend/tests/<context>.rs`, through the gRPC client against a test server, so they cover the wiring. Shared helpers live in `tests/common/mod.rs`: a `tests/common.rs` would be compiled as a test crate of its own. The `grpc-e2e` skill shows them.

## Async and time

`#[tokio::test]` for async tests, never a hand-built runtime. For code that waits, pause time instead of sleeping: the clock jumps ahead when every task is idle. Needs Tokio's `test-util` feature in `[dev-dependencies]`.

```rust
#[tokio::test(start_paused = true)]
async fn reminder_fires_after_one_hour() {
    let fired = tokio::spawn(wait_for_reminder(Duration::from_secs(3600)));
    tokio::time::advance(Duration::from_secs(3600)).await;
    assert!(fired.await.unwrap());
}
```

## Naming and assertions

- Name the behaviour, without a `test_` prefix: `free_places_never_goes_below_zero`, not `test_free_places`.
- One behaviour per test; arrange, act and assert separated by blank lines.
- `unwrap` and `expect` are fine in tests.
- Match error variants, not messages: `assert!(matches!(err, BookingError::UnitFull { .. }))`, not `assert_eq!(err.to_string(), "the unit has 0 free places")`.

## Running tests

Through moon, so caching and task dependencies apply:

```sh
moon run backend:test                                # one project
moon run :test                                       # every project with a test task
moon run backend:test -- execute_rejects_a_full_unit  # one test, by name filter
```

Use the `moon-run` skill for the details.
