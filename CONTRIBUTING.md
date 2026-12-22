# Contributing to Cup

## Connect your coding assistant to Linear

Open the repository root in your client. If you already have a working Linear connection, skip this setup.

- **Pi Roam** (`.pi/mcp.json`): In the project's **Settings → mcp.json**, enable **The project's file**. Review the file first: project MCP files can also start local programs.
- **Claude Code** (`.mcp.json`): Approve the project server when prompted, then run `/mcp` and select `linear`.
- **Cursor** (`.cursor/mcp.json`): Open **Cursor Settings → Tools & MCP** and enable `linear`.
- **VS Code with GitHub Copilot** (`.vscode/mcp.json`): Run **MCP: List Servers** from the Command Palette, select `linear` and start it.

Sign in with your own Linear account and authorize access to the [cup-audio workspace](https://linear.app/cup-audio). Keep credentials out of the repository.

To check the connection, ask your assistant to list the five most recent issues for team `CUP`. See [Issue tracker](docs/agents/issue-tracker.md) for what belongs in Linear and what belongs in GitHub Issues.
