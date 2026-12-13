# BusTrace
Know Your Bus. Track Your Journey. Travel with Confidence.

## Run in GitHub Codespaces
1. Upload all files (keep folders) to a new repository.
2. Code > Codespaces > Create codespace on main.
3. Terminal: `npm run demo`
4. Open port 3000. To test on a phone, set the port to Public.

GitHub Pages will NOT work: it cannot run the backend.

## Demo logins (demo mode only, password `demo1234`)
admin, officer, driver
Search KA00DEMO01 (simulated bus) or KA09AB1234 (needs the driver to start a journey).

## Real use
`ADMIN_PASSWORD='long-password' npm start` then log in as `admin`. Delete data.json first if you ran the demo.
Use a public Codespace port only for testing, never with demo logins and real data.
