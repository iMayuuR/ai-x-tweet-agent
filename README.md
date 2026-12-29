# AI Social Agent - Multi-Platform Posting

## Prerequisites
- Node.js 18+
- An API key for Google Gemini, FastRouter, or any OpenAI-compatible API

## Installation

1. Clone and install:
```bash
npm install
```

2. Configure environment variables in `.env`:

### Environment variables:
```env
GEMINI_API_KEY=your_gemini_api_key
AUTH_PASSWORD=your_secret_password
CRON_SECRET=a_long_random_string
# Optional: a GitHub token with no scopes, for a higher search limit when finding trending repos
GITHUB_TOKEN=
```

`AUTH_PASSWORD` is required in production. It also signs the login cookie, so changing it signs everyone out.
`CRON_SECRET` is required for the daily run at `/api/cron`. Vercel sends it automatically once it is set in the project's environment variables.

### Choosing the AI model

Set `GEMINI_API_KEY`, `FASTROUTER_API_KEY` or both. Each agent has a preferred provider and moves to the other one when that fails or its quota is used up:

| Agent | First | Backup | Own setting |
|-------|-------|--------|-------------|
| Curator | FastRouter | Gemini | `LLM_CURATOR` |
| Writer | Gemini | FastRouter | `LLM_WRITER` |
| Reviewer | FastRouter | Gemini | `LLM_REVIEWER` |
| Rework | Gemini | FastRouter | `LLM_REWORK` |

These are the providers:

| Provider | Required | Optional |
|----------------|----------|----------|
| `gemini` | `GEMINI_API_KEY` | `GEMINI_MODEL` (default `gemini-3.8-flash`) |
| `fastrouter` | `FASTROUTER_API_KEY` | `FASTROUTER_MODEL` (default: the free models below), `FASTROUTER_BASE_URL` |
| `custom` | `CUSTOM_LLM_BASE_URL`, `CUSTOM_LLM_API_KEY`, `CUSTOM_LLM_MODEL` | |

`LLM_PROVIDER` is optional: a comma-separated list of providers to try after the preferred one. It cannot replace the preferred one; an agent's own setting can.

FastRouter's free models need a paid credit balance above $1 and allow 10 requests per model per day ([details](https://docs.fastrouter.ai/explore-features/free-model-router)). Gemini's free tier also has a small daily limit. One generation makes 4 requests, one per agent, and sometimes a second rework. On FastRouter each agent starts with a different free model and moves to the next when one is used up, slow or gives a broken answer: `openai/gpt-oss-120b:free`, `openai/gpt-oss-20b:free`, `google/gemma4-26b:free`, `nvidia/nemotron-3-super:free` and `sarvam/sarvam-105b:free`.

### How posts are made

1. **Curator** picks the stories most likely to be shared from the live news and repo feeds.
2. The app opens each story's page, and the README of a GitHub repo, for its facts and image, and drops dead links.
3. **Writer** drafts two posts per story from those facts: a compact one with hashtags for X (280 characters) and a longer, story-style one for Threads (500 characters).
4. The app looks each story up on GitHub (stars, forks, age, last push) and Hacker News (points and comments of the last 30 days).
5. **Reviewer** uses those numbers to judge whether the story is a real hit, compares each post with the facts, and marks it ok, fix or reject.
6. **Rework** has the last word on everything flagged: it rewrites the post or drops the story. The Settings screen shows what was dropped and why.

The agents get up to 165 seconds in the worst case, so the routes ask Vercel for 180 seconds. That needs Fluid compute, which is on by default.

Every post gets its own image from `/api/card`: a **3D poster** with a short headline by the Writer, or for GitHub repos the top of the **README** in a window. Many sites, such as Medium, keep X from showing a link preview, so these come first and the link's own preview is a third choice. X and Threads links cannot carry an image, so attach it with **Share with image** (phones), **Copy image** or **Save**. The 3D scenes in `src/assets/scenes` are rendered by `scripts/render-scenes.py` with Blender.

The app adds the link, image and account tag from the story itself, so a model cannot invent them. Posts that are too long or contain numbers missing from the source are dropped, so a batch can have fewer than 10. So are posts that claim you tested or used something.

An agent's own setting replaces its whole list, so include a backup. Entries are `provider` or `provider:model`:

```env
LLM_WRITER=gemini,fastrouter
LLM_REVIEWER=fastrouter:openai/gpt-oss-120b:free,gemini
```

### Storage
Tweets, history, posted marks and stats are saved in Redis when these are set:
```env
KV_REST_API_URL=...
KV_REST_API_TOKEN=...
```
On Vercel, add **Upstash for Redis** from the Marketplace (Storage tab), connect it to this
project, then redeploy. Vercel sets both variables for you. Without them the app
uses temporary files on Vercel, which are lost on every redeploy, and `.cache/` elsewhere.

Tweets and saved runs are deleted automatically after 7 days. Stats are kept.

3. Run development server:
```bash
npm run dev
```

## Features

- ✨ Generate daily AI posts, with separate X and Threads versions, using Gemini, FastRouter, or any OpenAI-compatible model
- 🤖 Smart handle fallback for robust text
- 🐦 Share to X/Twitter (opens composer with pre-filled text)
- 🧵 Share to Threads (deep link)
- 📱 Perfect mobile responsive UI
- 📊 Posting statistics tracking
- 🕐 History browser & saved runs
- 🔄 Bulk operations (copy, share to platforms)
- 🎨 Platform-specific icons & styling

## Platform Support

| Platform | Method | Requirements |
|----------|--------|--------------|
| X/Twitter | Web Intent | Any browser |
| Threads | Web Intent | Any browser |
| Copy | Clipboard | None |

## API Endpoints

- `GET /api/daily` - Get today's tweets
- `POST /api/generate` - Generate new tweets
- `POST /api/post` - Post to platforms (supports multi-platform)
- `POST /api/mark` - Mark tweet as posted
- `GET /api/stats` - Get posting, model and token statistics
- `GET /api/config` - Get the models in use and the last generation's tokens
- `POST /api/config` - Update platform credentials
- `POST /api/mcp` - MCP server, see below

## Use it from other Claude projects

The app has an MCP server, so Claude can read its posts, stats and trending news, and generate new posts. Add `https://YOUR-APP.vercel.app/api/mcp` as a custom connector and sign in with the app's password. See [mcp-server/README.md](mcp-server/README.md) for the steps and for running it locally.

## Mobile Experience

- Install as PWA on home screen
- Bottom navigation bar
- Touch-optimized (44px+ targets)
- Swipe gestures
- Pull to refresh
- Offline-capable

## License

MIT
