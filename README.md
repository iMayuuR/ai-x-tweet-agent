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

Without `LLM_PROVIDER`, FastRouter is used when `FASTROUTER_API_KEY` is set, with Gemini as the backup. Set `LLM_PROVIDER` to choose yourself:

| `LLM_PROVIDER` | Required | Optional |
|----------------|----------|----------|
| `gemini` | `GEMINI_API_KEY` | `GEMINI_MODEL` (default `gemini-3.8-flash`) |
| `fastrouter` | `FASTROUTER_API_KEY` | `FASTROUTER_MODEL` (default: the free models below), `FASTROUTER_BASE_URL` |
| `custom` | `CUSTOM_LLM_BASE_URL`, `CUSTOM_LLM_API_KEY`, `CUSTOM_LLM_MODEL` | |

A comma-separated list is tried in order. `LLM_PROVIDER=fastrouter,gemini` uses FastRouter first and Gemini when FastRouter fails.

FastRouter's free models need a paid credit balance above $1 and allow 10 requests per model per day ([details](https://docs.fastrouter.ai/explore-features/free-model-router)). One generation makes 3 requests, one per agent. Each agent starts with a different free model and moves to the next when one is used up, slow or gives a broken answer: `openai/gpt-oss-120b:free`, `openai/gpt-oss-20b:free`, `google/gemma4-26b:free`, `nvidia/nemotron-3-super:free` and `sarvam/sarvam-105b:free`.

### How posts are made

1. **Curator** picks the stories most likely to be shared from the live news and repo feeds.
2. The app opens each story's page, and the README of a GitHub repo, for its facts and image, and drops dead links.
3. **Writer** drafts two posts per story from those facts: a compact one with hashtags for X (280 characters) and a longer, story-style one for Threads (500 characters).
4. **Editor** compares each draft with the facts and fixes or rejects it.

When a link has no preview image, the app draws a card from the story's title and facts. X and Threads links cannot carry an image, so attach the card with **Share with image** (phones), **Copy image** or **Save**.

The app adds the link, image and account tag from the story itself, so a model cannot invent them. Posts that are too long or contain numbers missing from the source are dropped, so a batch can have fewer than 10. So are posts that claim you tested or used something.

Each agent can use its own model with `LLM_CURATOR`, `LLM_WRITER` and `LLM_EDITOR`, written as `provider` or `provider:model`:

```env
LLM_PROVIDER=gemini
LLM_CURATOR=fastrouter:openai/gpt-oss-20b:free
LLM_EDITOR=fastrouter:openai/gpt-oss-120b:free,gemini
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

## Mobile Experience

- Install as PWA on home screen
- Bottom navigation bar
- Touch-optimized (44px+ targets)
- Swipe gestures
- Pull to refresh
- Offline-capable

## License

MIT
