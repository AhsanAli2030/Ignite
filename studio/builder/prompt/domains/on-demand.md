<!-- What a real on-demand business needs (ride-hailing, delivery, couriers, call-outs). Given to the planner and the spec writers. -->
# On-demand work: someone asks, the nearest free person takes it

This app matches a request to a nearby provider in real time. The `dispatch` capability (FORMAT §5.9) does the hard part and is proven: nearest-first timed offers, widening search, no double taking, restart safety, live position. **Always use it for matching. Never build matching out of your own steps.**

## The shape of it (keep these names where they fit the business)
- A **request** entity (`Ride`, `Delivery`, `Job`) with a state machine: searching → assigned → arrived → in progress → completed, plus cancelled and "nobody found". Pickup and drop-off as `int` columns in degrees × 1,000,000, a text address for each, the provider (optional relation), the price fields, and copies of what the requester needs to see about the provider (name, vehicle, plate): a related row only shows its label.
- A **provider** entity (`Driver`, `Courier`) tied to a sign-in, with a state machine (waiting for approval, offline, online), `lat`, `lng`, `heading`, `seenAt` and a `currentRide`-style optional unique relation to the request (the "slot").
- A **requester** entity (`Rider`, `Customer`) tied to a sign-in, with its own slot.
- An **offer** entity: the request, the provider, `expiresAt`, a copy of what the provider may read before accepting, and a state machine (pending, accepted, declined, expired). It needs `"unique": [["ride", "driver"]]`.
- A **tier** entity (`RideType`): base, per km, per minute and minimum, as `money`, with `active`.
- A **place** entity with `name`, `address`, `lat`, `lng`, public, so people can search places on the map.
- Both the requester's and the provider's roles are **not staff** (`"staff": false`): they each see only their own rows. Each has its own `registration`.

## The rules that must hold
- The price is fixed when the request is made, on the server, with the `dispatch` quote step. Never accept a price from the browser.
- One active request per requester: claim the requester's slot with `update` + `require` in the same procedure that creates the request.
- Accepting an offer claims the provider's slot with `update` + `require`, then fires the request's assign transition with `require: true`. The assign transition sets the provider and copies what the requester sees.
- Accept has a precondition that the offer hasn't run out.
- A provider who can't make it sends the request back to searching and resets the search's start time.
- Cancelling is free until the provider has arrived and a grace period has passed; then a fee is recorded.
- When a trip completes: commission, the provider's earnings (`adjust` the totals), and the counts. Ratings are once each, with `update` + `require`.
- New providers wait for approval by the staff role that runs the service, which also assigns their tier, and upload a licence (a `string` input and the `upload` element) before they can go online.
- A fare is worked out and recorded. Nothing is charged: no payment step, no card input.

## The demo
Set `demo` on the dispatch file: `center` in degrees for the business's own city, and 8–12 `places` in it with real names and addresses. Set `simulate` and a boolean `simulated` field on the provider, so one person can watch a whole trip.

## Screens that matter
- The requester's main page is a full map with a sheet: a wizard (pickup, drop-off, choose the ride type with the live price from the `dispatch.quote` read) while they have no active request, and the live ride while they do (`load` their profile `"detail": true, "live": 3` and the request by `$page.me.<slot>.id`).
- The provider's main page: go online or offline, the `locationReporter`, live offers (`each` over their pending offers with `"live": 2`, a `countdown` with `"variant": "seconds"`, Accept and Decline), and the current ride with its actions.
- The map of a ride is `{ "el": "map", "source": { "read": "dispatch.track", "input": { "request": "$page.ride.id" } }, "lat": "lat", "lng": "lng", "heading": "heading", "variant": "trip", "route": true, "live": 3 }`. The map behind the booking sheet reads `dispatch.nearby`.
- The office: a live map of providers, an approval queue, all requests, tiers, places.
