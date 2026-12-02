# Flight discovery integration

> IARA provides flight discovery and fare intelligence. It does not sell tickets, accept payments, issue tickets or manage reservations.

## Current status

Live flight discovery is **disabled**. No provider account, credentials, India route coverage approval, data-display rights, cache permission, or production access was supplied or verified. Therefore IARA does not claim live availability and does not show mock offers as real flights. Existing historical references, Stage 3 estimates, and the Google Flights outbound link remain separate.

The provider investigation found:

- [Skyscanner partner APIs](https://developers.skyscanner.net/docs/intro) advertise broad global inventory and return live search results, but access is partner-controlled. Its [FAQ](https://developers.skyscanner.net/docs/faqs) says the Flights API is intended for searches that lead to booking/deep links; for price-only use, it points customers to data products or GDS providers. IARA does not currently meet an approved partner relationship, India domestic route test, referral agreement, or permitted-display/caching review. Its [usage guidance](https://developers.skyscanner.net/docs/guides/usage-guidelines) also imposes attribution and deeplink expectations.
- [Duffel Offers](https://duffel.com/docs/api/offer-requests) documents flight-offer search and offer results, but this project has no Duffel account or API credentials and did not establish route-level DEL–BOM or broader India domestic coverage, fare-display rights, or retention terms.
- No sandbox or production account is configured for either candidate. No provider test was represented as a live verification.

Because no provider meets the project’s approval and coverage requirements, IARA preserves Google Flights as an external search destination and leaves live search disabled. The external link uses HTTPS and a fixed Google Flights host, with the selected route, departure date, cabin and INR currency in its query. The UI states that the traveler leaves IARA and external services control prices, availability and transactions. It does not create a booking.

## Read-only API

`GET /api/flights/search` is additive and rate-limited with the existing compute group. It does not reserve inventory, create orders, or accept payment or passenger identity data.

Required query fields:

| Field | Type | Rules |
| --- | --- | --- |
| `origin`, `destination` | supported city strings | Must be different and represented in the research catalog |
| `departure` | `YYYY-MM-DD` | 1–40 calendar days after the current India date |
| `cabin` | supported cabin string | Must be represented in the research catalog |
| `adults` | integer | 1–9; echoed in the provider response. The saved model prediction is only offered for one adult |
| `non_stop` | boolean | Filters normalized provider results when true |
| `currency` | string | INR only |

With no configured provider, the endpoint returns HTTP 503 with the standard `{"detail":"..."}` API error. With an adapter, success returns `status`, `provider`, `checkedAt` (UTC), normalized `criteria`, `options`, and an availability note. Each option includes airline and flight number, timezone-aware departure and arrival, duration, stop count, cabin, optional baggage, INR fare, optional validated external URL, and separate `modelEstimate` / `modelUnavailableReason` fields. Model estimates are generated only for one-adult journeys with supported route, cabin, airline and 1–40 day model horizon; `backend/research.py::predict` and the saved pipeline are reused unchanged. A provider fare is never presented as a model estimate, and an unsupported input does not get a prediction.

Provider response contract:

```json
{
  "adults": 1,
  "options": [{
    "origin": "Delhi", "destination": "Mumbai", "airline": "Air India",
    "flight_number": "AI123",
    "departure_at": "2026-12-11T08:00:00+05:30",
    "arrival_at": "2026-12-11T10:00:00+05:30",
    "duration_minutes": 120, "stops": 0, "cabin": "Economy",
    "currency": "INR", "fare": 5200.0, "baggage": "15 kg",
    "external_url": "https://www.google.com/travel/flights"
  }]
}
```

The adapter requires HTTPS in production, a 5-second timeout, streams and rejects response bodies above 2 MB, validates strict typed fields, requires the provider’s echoed adult count and exact route/date/cabin/currency match, and filters nonstop requests. `fare` is the total INR amount for all requested adults. For more than one adult, the saved model estimate is omitted because passenger count is not a model input. Invalid responses and provider failures return a generic 503 without leaking endpoint or credential details. External URLs are accepted only over HTTPS on `www.google.com` or its subdomains by default. An approved provider may add explicitly approved domains through `IARA_FLIGHT_REDIRECT_HOSTS`.

## Configuration

All values are server-side environment variables. Never add tokens to frontend variables, query strings, source files or logs.

| Variable | Default | Purpose |
| --- | --- | --- |
| `IARA_FLIGHT_SEARCH_ENABLED` | `false` | Explicit opt-in to the configured read-only adapter |
| `IARA_FLIGHT_SEARCH_URL` | unset | Approved provider’s normalized search endpoint |
| `IARA_FLIGHT_SEARCH_PROVIDER` | unset | Human-readable approved provider label |
| `IARA_FLIGHT_SEARCH_TOKEN` | unset | Optional server-only bearer token |
| `IARA_FLIGHT_REDIRECT_HOSTS` | `www.google.com` | Comma-separated trusted HTTPS redirect hosts |

Enable search only after legal/product review, route and cabin coverage checks, sandbox and production credentials, attribution, provider rate limits, permitted display/caching terms, operational monitoring, and an end-to-end response validation. Test at least representative Indian domestic routes before advertising coverage. No quote cache is implemented because provider caching terms are unknown. The public deployment must retain API rate limiting.

## Limitations

- No live provider is active; live results and live fare prediction comparisons are unavailable in the current deployment.
- India domestic route availability, fare conditions, refundability, baggage inclusion and final checkout totals depend on an approved provider and are not established by this adapter contract alone.
- A model estimate is a retrospective research output, not a guarantee of a current or future price.
- The current SHAP and LIME flows resolve archived research options; they are not attached to live provider results. The Home archive insights remain a separate historical context and are not a live tracking series.
- Provider offers can change between retrieval and external navigation. IARA does not claim that an external destination preserves an offer.
- Booking, ticketing, payments, identity collection, cancellation and refund operations are out of scope.
