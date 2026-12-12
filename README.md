# busticketmm
# mmbusticket
# mmbus

## Live schedules

The search page gets live schedules from the Busapi deployment configured by
`BUSAPI_BASE_URL`. Busapi returns schedule data only; booking links are created
by the main app only when a provider trip ID matches synced local trip and seat
inventory.

## Booking live trips locally

Live provider results link to the local seat-selection flow only after their local
inventory is synced. Create the operator, bus, route, trip, and seat records first,
then set `trips.provider_trip_id` to the trip identifier from `/api/live-trips`.
The provider identifier is the segment after `/main/trip/`; do not store the signed
booking URL or its integrity token. Run `npm run db:setup` to add the mapping column.
