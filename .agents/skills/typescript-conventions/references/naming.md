# Naming

## Files and folders

camelCase. A component file is PascalCase, named like the component it exports. Tests add `.test` before the extension. Biome's `useFilenamingConvention` checks the case.

```text
BookingForm.tsx         not booking-form.tsx or bookingForm.tsx
freePlaces.ts           not free-places.ts
freePlaces.test.ts      not freePlaces.spec.ts
bookingFormFields.ts    a component's helpers are not a component
server/eventPage/       folders are camelCase too
```

Route files in `src/routes/` are the exception: they name URL segments, so they are kebab-case (`my-events.tsx`, `[eventId].tsx`, `api/v1/ping.ts`). So are files whose names a framework fixes, such as `entry-server.tsx`. Repository scripts in the root `scripts/` folder are kebab-case too, named like the bash script, hook or task they belong to: `pre-tool-use.ts` next to `pre-tool-use.sh`.

## Identifiers

| Kind                                 | Case             | Example                               |
| ------------------------------------ | ---------------- | ------------------------------------- |
| Type, component, class               | PascalCase       | `Booking`, `BookingForm`, `IcsExport` |
| Function, variable, parameter        | camelCase        | `createBooking`, `guestCount`         |
| Module-level primitive constant      | UPPER_SNAKE_CASE | `MAX_GUESTS_PER_PLACE`                |
| Module-level object, array, function | camelCase        | `defaultFilters`, `weekdays`          |

```ts
const MAX_GUESTS_PER_PLACE = 8;

const defaultFilters = {
  onlyFree: false,
  minPlaces: 1,
} as const;
```

## Acronyms are words

Only the first letter is capitalised, whatever the case style.

```ts
type IcsExport = { readonly eventId: string; readonly downloadUrl: string };
// not: ICSExport, eventID, downloadURL
```

## Functions and booleans

Functions start with a verb. Booleans read as a yes/no question: `is`, `has`, `can`, `should`.

```ts
type Place = { readonly capacity: number; readonly booked: number };

const isFull = (place: Place): boolean => place.booked >= place.capacity;

const canBook = (place: Place, guests: number): boolean =>
  place.booked + guests <= place.capacity;
```

Not `full(place)`, `bookable`, `checkPlace(place)`.

## No type markers

A type's name is the noun it describes.

```ts
type Booking = { readonly id: string; readonly guests: number };
// not: IBooking, TBooking, BookingType, BookingInterface
```
