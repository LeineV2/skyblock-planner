# Player server

Loads SkyBlock players for the **Player inspector**, so that people who use the planner need no Hypixel API key. It only answers what the planner asks for, keeps answers for two minutes and limits each address to 30 requests a minute. The key is a setting on Vercel and never part of this repository.

## Set it up

1. Sign in at [vercel.com](https://vercel.com/signup) with GitHub and choose the free Hobby plan. It is for non-commercial projects.
2. Open [vercel.com/new](https://vercel.com/new) and import `skyblock-planner`.
3. Set **Root Directory** to `server`.
4. Under **Environment Variables**, add `HYPIXEL_KEY` with your key from [developer.hypixel.net](https://developer.hypixel.net/). A key from “Create API Key” stops after 3 days, so use a “Personal API Key” for good.
5. Click **Deploy**, then open the address you get. It says whether the server works.
6. Put that address into `SERVER` in [`src-tauri/src/players.rs`](../src-tauri/src/players.rs).

After you change `HYPIXEL_KEY`, redeploy the project. Changes to this folder on `main` are deployed by themselves.

To limit visitors more strictly, add a rule in Vercel under **Firewall**: request path equals `/api/player`, action **Rate Limit**, 30 requests in 60 seconds per IP.
