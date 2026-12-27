# Security and privacy

PRISM processes local source code and can send sanitized excerpts to a user-selected AI provider only after explicit consent. Automatic redaction is best effort. Review `analysis/ai-payload.json` before allowing cloud requests and exclude confidential material. `--offline` avoids inference, and `--provider ollama` restricts requests to loopback.

Do not attach credentials or private repository content to public issues. Report a suspected privacy or security defect privately to the repository maintainer through the hosting platform's security advisory mechanism when available. This project does not yet have a dedicated security contact address.

Outputs and local caches contain repository-derived information. Protect them with the same care as the source. File permissions are restricted where the operating system supports them; Windows ACLs follow the parent directory. This tool is not a secret-scanning compliance product and does not guarantee detection of every secret representation.

The threat model and data flow are described in [architecture.md](docs/architecture.md). Keep dependencies updated and run `npm audit` before release.
