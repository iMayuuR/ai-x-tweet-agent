# MCP server

Lets Claude use this app's data from any other project.

| Tool | What it does |
|------|--------------|
| `list_posts` | Lists or searches the posts of the last 7 days, with the X and Threads versions, source link, image and posted marks |
| `get_stats` | Posts generated and shared per day and platform, AI tokens, and calls and failures of each model |
| `get_last_generation` | Models used, time, error, and what the reviewer dropped in the latest batch |
| `get_trending_news` | AI stories and repos trending right now, fetched live |
| `generate_posts` | Makes a new batch with the app's own pipeline (Curator, Writer, Reviewer, Rework) and saves it as today's batch |

`generate_posts` is the only tool that changes anything. It uses the daily AI quota, publishes nothing, and picks the stories itself. The batch it replaces on the home screen stays in the saved runs. If a batch takes longer than 45 seconds, the tool answers "running" and the posts appear in `list_posts` when they are ready.

## Connect by URL

Works in claude.ai, Claude Desktop and Claude mobile. There is nothing to install and no key to copy.

1. In Claude, open [Customize > Connectors](https://claude.ai/customize/connectors) and click **Add custom connector**.
2. Enter `https://YOUR-APP.vercel.app/api/mcp`, with your production address, and leave the OAuth fields empty.
3. Connect, and enter the app's password (`AUTH_PASSWORD`).

In a chat, turn the connector on under **+ > Connectors**.

In Claude Code, run this, then `/mcp` inside Claude Code to sign in:

```bash
claude mcp add --transport http --scope user tweet-agent https://YOUR-APP.vercel.app/api/mcp
```

Only Claude and apps on your own computer can sign in this way. You stay connected as long as you use it at least once every 90 days. Changing `AUTH_PASSWORD` disconnects every client.

## Run it on your computer

This reads Redis directly, without going through the Vercel app. It needs Node.js 22.12 or newer.

```bash
git clone https://github.com/iMayuuR/ai-x-tweet-agent
cd ai-x-tweet-agent
npm install
```

Copy the Redis values from the project's environment variables on Vercel. Then, for Claude Desktop, open **Settings > Developer > Edit Config** and add this to `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "tweet-agent": {
      "command": "node",
      "args": ["/full/path/to/ai-x-tweet-agent/mcp-server/index.mjs"],
      "env": {
        "KV_REST_API_URL": "https://....upstash.io",
        "KV_REST_API_TOKEN": "value of KV_REST_API_READ_ONLY_TOKEN"
      }
    }
  }
}
```

On Windows, write the path as `C:\\path\\to\\ai-x-tweet-agent\\mcp-server\\index.mjs`. Restart Claude Desktop afterwards.

For Claude Code:

```bash
claude mcp add --scope user \
  --env KV_REST_API_URL=https://....upstash.io \
  --env KV_REST_API_TOKEN=value-of-KV_REST_API_READ_ONLY_TOKEN \
  --transport stdio tweet-agent -- node /full/path/to/ai-x-tweet-agent/mcp-server/index.mjs
```

The read-only token is enough for everything except `generate_posts`. That tool only appears when `GEMINI_API_KEY` or `FASTROUTER_API_KEY` is set too, and then needs the full `KV_REST_API_TOKEN` to save the batch.

Keep these values out of git.
