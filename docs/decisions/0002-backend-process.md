# 0002 Backend process

A detached Node service on 127.0.0.1 with a bearer token, found through `<dataDir>/backend.json`. The renderer never sees the token; the Electron main process proxies requests. Runs are saved to disk and restored on start (interrupted runs come back paused). The backend exits after `ASTRO_BACKEND_IDLE_MS` of inactivity when no run is working.
