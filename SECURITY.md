# Security policy

## Report a vulnerability

Use [GitHub's private vulnerability report form](https://github.com/ahmz1833/gonja/security/advisories/new). Keep potential vulnerabilities out of public issues and pull requests. Include the affected package or image version, host setup, expected authorization boundary, observed impact and a minimal reproduction with disposable data.

Remove credentials, cookies, private keys and object names, connection strings, signed URLs and share tokens. Avoid attaching full request logs or Playwright traces. If a live secret was disclosed, rotate it and revoke affected shares promptly.

## Deployment boundaries

- **Credentials.** Keep storage secrets and profile files on the server. Use credentials scoped to the operations and buckets you need. Protect the state database and its backups because share records contain usable tokens. Restrict access to provider diagnostics and redact URLs from proxy logs.
- **Presigned URLs.** Anyone holding a [presigned URL](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html) can use its grant while valid. Set short lifetimes and serve the app and storage over HTTPS. Keep untrusted uploads on a separate origin and restrict bucket CORS to your app origins.
- **Share links.** A share grants access to a key, including a replacement at that key. The quota counts redirects. Revocation blocks future redemptions, but a signed redirect target can still work until expiry. Use `resolveShareCreator` to recheck the creator's permissions and `guard` to restrict anonymous redemption when required.
- **Authorization.** Resolve actors from verified sessions and enforce CSRF protection on cookie-authenticated actions. Limit permissions, `allowedBuckets` and `allowedPrefixes` explicitly. Omitted scopes allow all configured resources within the remaining permissions. Check source and destination on moves. Keep the role-switching workbench on loopback.
- **Server-side request forgery.** Treat profiles and provider endpoints as operator configuration. Never derive an S3 endpoint or share origin from user input or unvalidated request headers. Allowlist expected hosts and restrict outbound connections to the intended storage networks. Review [OWASP's SSRF prevention guidance](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html) for hosts that accept tenant configuration.

See [deployment](./docs/deployment.md) and [host integration](./docs/embedding.md) for configuration details.
