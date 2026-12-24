# Kipenga deployment

Kipenga deploys as a Vite frontend on Vercel and an Express API on Render. The Render configuration intentionally does not create a database; choose a PostgreSQL plan in Render and provide its connection string rather than accidentally provisioning a paid resource.

## Render API

1. Create a Render PostgreSQL database and a Blueprint from this repository's `render.yaml`.
2. Set `DATABASE_URL` on the API service to the database's internal connection string. Do not use the local `localhost:5433` URL.
3. Set `CLIENT_ORIGIN` to the Vercel production origin, with no trailing slash. Multiple exact origins can be comma-separated.
4. Add `API_FOOTBALL_KEY` and `OPENAI_API_KEY` through the Render dashboard only. The OpenAI key is optional; the assistant will show setup guidance until it is configured.
5. After adding `API_FOOTBALL_KEY`, enable `AUTO_SYNC=true` if scheduled fixture syncing is wanted. It is off by default to avoid unconfigured or unnecessary provider calls.

The API start command applies pending Prisma migrations and seeds the competition catalog before starting Express. `/health` is the Render health check.

The production database is separate from the local database; this setup does not copy local match records, VAR incidents, or Fan Jury votes. To import the public English Premier League history later, run `npm run seed` from the server directory with the production database configured.

## Vercel frontend

1. Import the GitHub repository into Vercel and set the project Root Directory to `client`.
2. Use `npm run build` as the build command and `dist` as the output directory.
3. Set `VITE_API_URL` to the deployed Render API origin, for example `https://kipenga-api.onrender.com`.
4. Deploy the frontend, then set the resulting Vercel production origin as Render's `CLIENT_ORIGIN`.

The `client/vercel.json` rewrite supports direct navigation to React Router routes. `VITE_API_URL` is public configuration, not a secret. Do not put database or provider credentials in Vercel frontend variables.
