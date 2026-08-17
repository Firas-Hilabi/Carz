# Field-level encryption

Sensitive fields never travel in the clear, even over HTTPS, and never sit in the
database in the clear.

## Why, given TLS

TLS terminates somewhere. Here it terminates at nginx, which forwards **plaintext
HTTP** to Node — without this layer the National ID crosses that hop in the clear
and is one `log_format` change from an access log. The same applies to any
TLS-inspecting proxy or CDN.

It also shrinks the blast radius of ordinary mistakes: a debug line dumping a
request body, an error tracker capturing payloads, a `tcpdump` on loopback.

## What is protected

- **Request:** `nationalId`, `dateOfBirth`, `declaredMonthlyIncomeSar`
- **Response:** credit score, verified income, existing commitments,
  debt-to-income, ID last four
- **At rest:** the National ID

Everything else — name, email, chosen car, decision outcome — travels as ordinary
JSON. A fully opaque API is far harder to debug and review, and the marginal
protection over TLS for a car model is nil.

## The scheme

```
client                                        server
  │  GET /api/crypto/public-key
  │ ─────────────────────────────────────────▶
  │ ◀─────────────────  { keyId, RSA-OAEP-256 public JWK }
  │
  │  generate AES-256-GCM session key, wrap it,
  │  encrypt { nationalId, dateOfBirth, income, nonce, issuedAt }
  │
  │  POST /api/applications { fullName, carId, …, sealed }
  │ ─────────────────────────────────────────▶
  │                          unwrap, decrypt, check replay, validate
  │ ◀─────────────────  201 { application, sealed }
```

- **AES-256-GCM** for the payload — authenticated, so a tampered ciphertext fails
  to decrypt rather than decrypting to nonsense. Fresh 12-byte IV per message.
- **RSA-OAEP-256** for the key only. 2048-bit RSA carries ~190 bytes and is slow;
  it wraps the 32-byte AES key, nothing more.
- **One session key per application**, held in memory with a 30-minute TTL.
- **WebCrypto on both ends**, one implementation in
  `shared/src/crypto/envelope.ts`.

## Replay guard

The sealed payload carries a `nonce` and `issuedAt`. The server refuses an
envelope it has seen, or one minted more than two minutes ago. A timestamp alone
allows replay inside the window; a nonce alone would mean remembering every nonce
ever issued.

The nonce lives **inside** the ciphertext, and freshness is checked after
decryption. Outside, an attacker could vary it freely and replay the same
ciphertext forever.

## At rest

| Column | Purpose |
|---|---|
| `national_id_ciphertext` | AES-256-GCM under `DATA_ENCRYPTION_KEY` |
| `national_id_index` | HMAC-SHA256 under a **separate** key, for lookup without decrypting |
| `national_id_last4` | The only fragment ever displayed |

The index is keyed, not hashed: there are ~10⁹ valid Saudi IDs, minutes of GPU
time against unkeyed SHA-256. Keyed HMAC removes that option from an attacker who
has the database but not the key — the realistic breach.

Layout is `[12-byte IV][16-byte tag][ciphertext]`, so the column is
self-describing.

## What this does not protect against

- **Not end-to-end encryption.** The server holds the private key and can always
  read the payload — necessarily, since it decides on the data.
- **A compromised client sees everything.** Hence the strict CSP and no
  third-party scripts.
- **Key delivery still trusts TLS.** Pinning `keyId` at build time would close
  this; it is not done.
- **Metadata is not hidden** — that an application exists, when, and its outcome.
- **Keys live in environment variables** and belong in a KMS.

## Rotation

Rotating the **transport keypair** is safe: clients get `SESSION_KEY_UNKNOWN`,
re-fetch and retry once, invisibly.

Rotating **`DATA_ENCRYPTION_KEY`** requires re-encrypting existing rows. There is
no migration for that here. Losing it makes every stored ID unrecoverable.

In development, leaving `CRYPTO_PRIVATE_KEY_PKCS8` blank generates an ephemeral
keypair at boot. `config.ts` refuses to start in production without a real one.

## Verifying it

[`examples/seal-request.mjs`](./examples/seal-request.mjs) runs the whole flow in
plain Node with no dependencies.

```bash
node server/docs/examples/seal-request.mjs          # one clean approval
node server/docs/examples/seal-request.mjs --all    # every scenario
```

These checks pass without a database, since the envelope is processed before
anything touches MySQL:

```bash
curl -s -XPOST localhost:3000/api/applications \
  -H 'content-type: application/json' \
  -d '{"fullName":"Test","nationalId":"1023400011"}' | jq '.error.code'
# "SEALED_PAYLOAD_REQUIRED"
```

Submitting the same envelope twice gives `SEALED_PAYLOAD_REPLAY`; flipping one
byte of `ciphertext` gives `SEALED_PAYLOAD_INVALID`; changing `keyId` gives
`SESSION_KEY_UNKNOWN`. And in the network tab, no request body anywhere contains
a readable National ID.
