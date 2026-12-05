# API test scripts

## `create-car-group-test.mjs`

Recreates the **Car Group** test setup (5 buyer accounts + Dealer 1) through the
application's existing REST APIs only. It authenticates the existing accounts,
verifies Dealer 1 has a valid selected deal, creates or resumes a single
`Car Group`, selects that dealer's deal for the new group, opens voting, casts
all five votes, then lets the creator close voting and select the deal.
It **stops immediately** — no purchase, payment evidence, invoice or agreement
is created.

### Configure

| Variable | Purpose |
|---|---|
| `WISHLIST_API_URL` | Required. API base URL, e.g. `http://localhost:5000/api`. |
| `WISHLIST_BUYER1_TOKEN` … `WISHLIST_BUYER5_TOKEN` | Bearer tokens for `buyer@gmail.com`, `buyer1…4@gmail.com` (preferred). |
| `WISHLIST_BUYER1_PASSWORD` … `WISHLIST_BUYER5_PASSWORD` | Fallback login passwords if tokens are not supplied. |
| `WISHLIST_DEALER_TOKEN` / `WISHLIST_DEALER_PASSWORD` | Credentials for `dealer1@gmail.com`. |
| `WISHLIST_ALLOW_PRODUCTION=true` | Required only if the API URL is not localhost. Do not set against production without explicit authorization. |

Secrets are never stored in the file; supply them via your shell or `.env`
loader. No account is registered and no MongoDB record is written directly.

### Run (test environment)

```bash
WISHLIST_API_URL=http://localhost:5000/api \
WISHLIST_BUYER1_PASSWORD='...' WISHLIST_BUYER2_PASSWORD='...' \
WISHLIST_BUYER3_PASSWORD='...' WISHLIST_BUYER4_PASSWORD='...' WISHLIST_BUYER5_PASSWORD='...' \
WISHLIST_DEALER_PASSWORD='...' \
node scripts/create-car-group-test.mjs
```

The script is idempotent: if an active `Car Group` created by
`buyer@gmail.com` already exists, it resumes that group instead of creating a
duplicate. It stops with a clear message if any prerequisite is missing.
