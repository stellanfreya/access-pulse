# AccessPulse

AccessPulse is a community-reported accessibility status board for elevator outages, blocked ramps, broken automatic doors, and other access barriers. Reports update across connected browsers in real time, are saved in `data/reports.json`, and expire two hours after the latest confirmation.

## Run locally

Requires Node.js 18 or newer. No package installation is needed.

```sh
npm start
```

Open [http://localhost:3000](http://localhost:3000). Set `PORT` to use a different port. Run the focused server helper tests with `npm test`.

## Deploy to Render

The included `render.yaml` defines a free Node web service. To publish it, connect this GitHub repository to Render and deploy the Blueprint from the branch you want to publish. Render will provide the public URL after deployment. This free setup stores reports on the service's ephemeral filesystem: reports may be lost after a restart or sleep, and the service may take time to wake up. Live updates work between connected browsers while the service is running, but this is a demo deployment rather than durable public reporting.

## Data boundaries

This MVP uses a single Node process and a local JSON file; it has no hosted database, accounts, geolocation, venue verification, or route calculation. Reports are unverified community submissions on the machine running the server, not a city-wide or official data feed. For public multi-instance deployment, replace the local store and in-memory event stream with a shared database and realtime service, and add appropriate moderation, privacy, and abuse protections.
