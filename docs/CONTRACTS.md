# Gonja contracts

The public API is defined by [storage and handler types](../packages/core/src/contracts.ts) and [browser types](../packages/ui/src/contracts.ts). The [embedding guide](./embedding.md) shows how to compose the layers.

## Boundaries

1. The host resolves its current user to a Gonja actor. The browser receives only that actor, permitted bucket descriptors and the presign limit. Credentials and endpoint configuration stay on the server.
2. The browser calls a typed JSON action with a location and, for object operations, a full key. A key is supplied as a JSON string. URL encoding happens at the provider boundary. Prefixes end in a slash, except the empty root. The share inspector also accepts an exact file key in its prefix field.
3. The handler validates request shape, permissions and the complete resource scope. A host guard can further restrict access. It invokes a storage service and records an audit event in the state store. A storage service can be wrapped to mirror metadata in a host index.
4. Core maps configured profile IDs to isolated SDK clients and bucket descriptors. It provides direct-upload signatures and server-side object operations. No web framework is required.
5. The picker and explorer use the same client as imperative host calls. Their CSS lives in a shadow root. The React package delegates to the same implementation and cleans up when a component unmounts.

## Operation semantics

- The server trusts neither profile IDs nor key paths from the browser. Both source and destination must be in scope on every page of a move. Replacement uploads also require mutation permission.
- A move stays in one bucket. A folder move page returns destination keys for successful copies, source keys with safe messages for failures and an optional last source key for the next page. Successful items may already be gone from the source. Stopping between pages does not roll back completed keys.
- Multipart part numbers start at 1. The client submits an ordered ETag manifest. On error or cancellation it attempts to abort and an administrator can release remaining storage through cleanup.
- A preview uses a short signed GET. A separate presign operation accepts an explicit TTL and attachment settings. Revocable grants live in a store whose quota check and increment must be atomic. Audits correlate share actions by an irreversible token digest.
- Policy preview returns the current and proposed documents, a line diff and a revision of the existing policy. Application validates the proposed change again and compares the current provider revision before writing.
