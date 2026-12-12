# Who do I tell?

Describe a problem in Seattle (a pothole, a dark streetlight, someone who needs outreach) in any language. The app searches official government sites live, tells you which office handles it, and drafts the report for you, with a source link on every claim.

Built for the Seattle Claude Community x Tavily Build Day, "City Hall Decoded" track.

## How it works

1. Claude Haiku turns the description into two English search queries.
2. Tavily searches official domains only (seattle.gov, kingcounty.gov, wsdot.wa.gov and others, see `lib/tavily.ts`).
3. Claude Opus writes the answer from those pages only: agency, how to report, a draft report, and which sources it used.

## Run it

```bash
npm install
cp .env.example .env.local   # then add your two keys
npm run dev
```

Open http://localhost:3000.

- `ANTHROPIC_API_KEY`: from console.anthropic.com
- `TAVILY_API_KEY`: from app.tavily.com

## Where things are

- `app/page.tsx`: the page
- `app/api/route-report/route.ts`: the server route (search, then answer)
- `lib/tavily.ts`: Tavily search and the list of official domains
- `lib/schema.ts`: the answer shape shared by server and page
