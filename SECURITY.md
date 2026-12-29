# Security

Please don't open a public issue for a security problem. Use **Security > Report a vulnerability** in this repository. Only the latest version gets fixes.

## How it protects your data

- Without `OS_HOST`, the server only listens on `127.0.0.1` and has no login. Any program running on your computer can reach it.
- With `OS_HOST`, it accepts only that domain and needs a session. It must be behind HTTPS.
- Passwords are stored as salted PBKDF2 hashes with 600,000 rounds, and sessions as SHA-256 hashes. Repeated wrong passwords are slowed down.
- The database is not encrypted. Backups contain everything, including your private calendar addresses, so keep them somewhere safe.
