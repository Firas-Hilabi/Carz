# Catalogue, health and keys

The routes that carry no personal data.

---

## `GET /api/cars`

Public catalogue, `Cache-Control: public, max-age=60`.

```jsonc
{
  "cars": [
    {
      "id": "66666666-6666-4666-8666-666666666666",
      "make": "MG", "model": "MG5", "year": 2025,
      "trim": "STD", "bodyType": "Sedan",
      "priceSar": 64000,
      "imageUrl": null,
      "leaseOptions": [
        { "id": "…", "termMonths": 24, "annualKm": 15000,
          "downPaymentSar": 3200, "monthlyPaymentSar": 1005 }
      ]
    }
  ]
}
```

`imageUrl` is always `null` — the CSP forbids remote images, so the frontend
draws a tinted silhouette per body type.

Monthly payments are computed at seed time from a deliberately simple model:
financed amount, flat profit rate, assumed residual, plus VAT. Real lease pricing
uses money factors and residual tables per trim.

Returns `503 DB_UNAVAILABLE` when MySQL is unreachable.

---

## `GET /api/health`

```json
{
  "status": "degraded",
  "db": "down",
  "gov": { "identity": "open", "credit": "closed" },
  "uptimeSeconds": 412,
  "version": "1.0.0",
  "dbError": "Access denied for user 'root'@'localhost'"
}
```

**Returns `503` when the database is unreachable**, so a load balancer reaches
the same conclusion a user would. A health check reporting `ok` during an outage
turns a visible problem into an invisible one.

`gov` exposes each provider's circuit breaker: `closed` normal, `open` means we
have stopped calling a failing provider, `half_open` means one probe is allowed.
The two providers have independent breakers.

`dbError` appears only when the database is down and carries the driver's
message — operational detail, never personal data.

### `GET /api/health/live`

Liveness, not readiness. Point a container restart policy at this and an uptime
monitor at `/api/health`; using readiness for both means a database blip restarts
a healthy process.

---

## `GET /api/crypto/public-key`

```json
{
  "keyId": "VgtCSunlcxQpchth",
  "alg": "RSA-OAEP-256",
  "publicJwk": { "kty": "RSA", "n": "…", "e": "AQAB" },
  "maxAgeSeconds": 300
}
```

The key clients wrap their AES session key to. `keyId` must be echoed in every
envelope; it is derived from the modulus, so a client holding a stale key can be
told precisely why (`SESSION_KEY_UNKNOWN`) rather than getting a generic failure.

In development, leaving `CRYPTO_PRIVATE_KEY_PKCS8` unset generates an ephemeral
keypair at boot, so every restart changes `keyId`. Clients recover automatically.

---

## `GET /api/docs`

Swagger UI over [`../openapi.yaml`](../openapi.yaml). Enabled outside production,
or explicitly via `ENABLE_API_DOCS=true`.

Swagger UI needs inline scripts and styles, which the app-wide CSP forbids. The
header is removed for this one path rather than weakening the policy protecting
the page where applicants type their National ID.
