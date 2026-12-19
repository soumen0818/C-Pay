# C-Pay security policy

## Report a vulnerability privately

Keep vulnerability details out of public issues, pull requests, discussions and logs.

1. If GitHub offers **Report a vulnerability** on the [repository security page](https://github.com/soumen0818/C-Pay/security), sign in and [submit a private report](https://github.com/soumen0818/C-Pay/security/advisories/new).
2. If the form is unavailable, [request a private reporting channel by email](mailto:dassoumen0818@gmail.com?subject=C-Pay%20private%20security%20contact%20request) using the [maintainer's published contact](https://github.com/soumen0818). Send only the project name and a request for a secure channel. Wait for confirmation before sharing technical details.

In the agreed private channel, include the affected component and commit or
build, the environment, what you expected, what happened and the potential
impact. Include minimal reproduction steps using synthetic data and redacted
evidence. Flag any immediate risk to funds or user data in the first line.

Never send wallet seeds, PINs, recovery passwords, access tokens, service-role
keys or another person's data, even in a private report.

## Supported versions and scope

Only the latest commit on `main` receives security fixes. Older builds, tags
and forks do not receive backports. If you found a problem on an older build,
include its version and say whether you could check it on `main`.

This policy covers code and configuration maintained in this repository:

- The mobile wallet, local key storage, authentication, backup and recovery.
- The relayer, including account binding, payment submission and ledger ingest.
- Supabase migrations, database functions, access policies and storage rules.
- Stellar scripts in `Blockchain/` and the repository's build and release workflows.

Report flaws in C-Pay's use of third-party services here. For vulnerabilities
in a provider's own infrastructure, use that provider's disclosure process.

## Response targets and disclosure

Maintainers aim to acknowledge a private contact request or report within
**3 business days** and provide an initial assessment within **7 business
days** of receiving the details. For confirmed issues, the target is an
update every **14 calendar days** until resolution. These are response
targets. Fix timing depends on severity, affected versions and testing.

Use the same private thread to follow up or share new evidence. Coordinate
publication with the maintainers so users have time to apply a fix.

## Safe harbour

Use local instances or your own Stellar testnet accounts with synthetic
data. Only test systems you own or have explicit permission to test. Avoid
production systems, real funds, service disruption, social engineering and
access to other people's accounts. If you encounter private data, stop,
avoid copying it and notify the maintainers privately.

The project will not pursue legal action for good-faith research conducted
within these boundaries and reported privately. This commitment applies
only to the project. It cannot authorize testing third-party systems or
bind other parties.
