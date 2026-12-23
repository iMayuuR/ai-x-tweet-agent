# AI Social Agent - Multi-Platform Posting

## Prerequisites
- Node.js 18+
- Google Gemini API Key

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

### Storage
Tweets, history, posted marks and stats are saved in Redis when these are set:
```env
KV_REST_API_URL=...
KV_REST_API_TOKEN=...
```
On Vercel, add **Upstash for Redis** from the Marketplace (Storage tab), connect it to this
project, then redeploy. Vercel sets both variables for you. Without them the app
uses temporary files on Vercel, which are lost on every redeploy, and `.cache/` elsewhere.

3. Run development server:
```bash
npm run dev
```

## Features

- ✨ Generate 10 daily AI tool tweets using Gemini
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
| Threads | Deep Link | Threads app installed |
| Copy | Clipboard | None |

## API Endpoints

- `GET /api/daily` - Get today's tweets
- `POST /api/generate` - Generate new tweets
- `POST /api/post` - Post to platforms (supports multi-platform)
- `POST /api/mark` - Mark tweet as posted
- `GET /api/stats` - Get posting statistics
- `GET /api/config` - Get platform configuration status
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
