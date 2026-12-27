# Fixtures

The files use the header rows of the PY2027 Exchange PUFs. Every data row is invented: the state code
`ZZ`, issuers, plans, counties and rates do not exist. They contain deliberate defects, such as
duplicate keys, malformed amounts and a truncated row, that the loader tests expect to be quarantined.
