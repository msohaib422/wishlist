# Wishlist frontend

React 19 + Vite + Tailwind CSS v4 single-page app for the Wishlist group-buying marketplace.

See the [repository README](../README.md) for setup, environment variables and deployment instructions. The complete implementation status is in [IMPLEMENTATION_REPORT.md](../IMPLEMENTATION_REPORT.md).

During local development, `/api` requests are proxied to the Express backend on port 5000 (see `vite.config.js`). In production the app is served from `frontend/dist` on Vercel with the API on the same origin.
