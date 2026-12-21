# C-Pay Stellar setup

This private package generates operator keypairs and sets up the distribution
account's Circle USDC trustline. The app signs payments locally. The relayer
handles sponsorship and [payment validation](../relayer-service/paymentValidation.js),
including seven-decimal precision and the 28-byte UTF-8 text memo limit.

## Canonical asset

| Network | Code | Circle issuer |
| --- | --- | --- |
| Testnet | `USDC` | `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5` |
| Public | `USDC` | `GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN` |

The code rejects any different issuer for these networks. The testnet issuer is
documented by Stellar and test tokens come from the
[Circle Faucet](https://faucet.circle.com/). They have no monetary value.

## Running tests

After installing dependencies with `npm ci` in `Blockchain/`, run `npm test`
in the same directory to check the configuration and Stellar rail logic.

## Testnet setup

Use Node.js 20 or later. From the Blockchain directory run the following in a
private terminal. Generated secrets must stay out of source control and the app.

```sh
npm ci
cp .env.example .env
npm run create:keypairs
```

Copy the matching DISTRIBUTION_PUBLIC_KEY and DISTRIBUTION_SECRET lines into
.env. The sponsor pair is for the relayer and is unused here. Leave the example
network, issuer and positive trustline limit unchanged.

```sh
npm run setup:usdc
```

Friendbot funds the testnet account with XLM for reserves and fees. The command
creates the USDC trustline if missing. Run it again to verify the existing
trustline. Request test USDC from the Circle faucet using only the public key.

Only testnet and public are accepted. The network selects the default Horizon
endpoint and passphrase. For public use a separately funded account and the
public issuer above. Friendbot is disabled there.
