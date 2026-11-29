# TicketHub — Full-Stack Ticket Reservation System (Lab Sheet 09)

Single-page web UI + JWT-secured REST API served from one Spring Boot 3 application with MongoDB persistence, network access (`0.0.0.0:8080`), CORS, and ngrok support.

## Features
- Responsive mobile-first SPA (`/index.html`, `/assets/styles.css`, `/assets/app.js`) with Dark Mode
- Full CRUD for Users (`ADMIN`), Events (`ADMIN` / `ORGANIZER`), and Reservations (`CUSTOMER` / `ADMIN`)
- Atomic seat reservation & seat count updates via `MongoTemplate` (`PUT /api/reservations/{id}`)
- Built-in **JWT Inspector & Tamper Test** in the UI
- Environment overrides (`MONGODB_URI`, `JWT_SECRET`) & `server.forward-headers-strategy=framework` for ngrok

## Quick Start
```bash
docker compose up -d
mvn spring-boot:run
```
Open `http://localhost:8080` (or `http://<LAN-IP>:8080` on mobile, or via `ngrok http 8080`).
