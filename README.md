# Mini Figures

A LEGO-style minifigure card and team hub for the kids I coach at a STEM academy (Bottactix).

Each team leader designs a minifigure and gets a collectible card for it. The **Hub** is where the work happens after that:

- **Kids' app:** team progress, an idea library, a parts store paid for with in-app coins, and the team's figure
- **Coach Room:** coaches see and manage only their own teams
- **Admin tools:** a Parts Studio that cuts a LEGO piece out of any photo (flood-fill background removal), then places and prices it

## Stack

- Plain HTML, CSS and JavaScript, with no framework and no build step
- Supabase for auth, the database and photo storage, protected by row-level security
- Hosted on Cloudflare (static assets via `wrangler.jsonc`), with a strict Content-Security-Policy in `_headers`

## Run it locally

Serve the folder with any static server:

```bash
npx serve .
```

Then open `/hub/?demo=1` on localhost to try the Hub with sample data and no database.
