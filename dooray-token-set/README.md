# dooray-token-set

Store a newly issued Dooray API token in every place this machine reads it, without the token
ever appearing on a command line, in stdout or in shell history.

```bash
dooray-token-set   # paste the token at the hidden prompt
```

1. Checks the token with `GET /common/v1/members/me`; anything but HTTP 200 aborts with no change.
2. Rewrites `export DOORAY_API_TOKEN=...` in `~/.zshenv` (appends if missing).
3. Sets `mcpServers.dooray-mcp.env.DOORAY_API_TOKEN` in the Claude desktop app config, if that server exists.
   Quit the desktop app before running (it rewrites the file from memory and reverts the token), start it afterwards.
4. Stores the token in dooray-cli (`config set api-key -`, keychain) and switches `auth-mode` to `api-key`.

Both files are backed up as `<file>.bak-<timestamp>`. Issue tokens at `https://<tenant>.dooray.com/setting/api/token`.
To go back to web-session auth, run `dooray-session-refresh`.
