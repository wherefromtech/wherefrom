# Security

## Reporting a vulnerability

Please don't open a public issue. Report it privately through
[GitHub security advisories](https://github.com/wherefromtech/wherefrom/security/advisories/new)
or by email to info@wherefrom.net with "Security" in the subject. You'll get a reply within a week.

## How Wherefrom handles data

- The library sends the answer and the candidate source passages to the model adapter **you**
  configure, and nowhere else.
- It never reads environment variables, stores keys or sends telemetry.
- The playground on wherefrom.tech calls your chosen provider directly from your browser. Your key
  stays in browser memory and is never sent to or stored by the site.
