# CIT-FIND

CIT-FIND is a public Lost & Found board for the CIT-U community. Visitors can browse, search, and report lost or found items without creating an account. A hidden, admin-only login gives authorized staff access to the management dashboard.

The app is a single Vercel project: static frontend files in `config/public`, serverless API functions in `config/api`, and a MySQL-compatible database with Cloudinary image hosting.

---

## Features

### Public
- Browse all available lost and found items
- Centered search bar to filter items by title or description
- View item details, location, category, and time reported
- Contact the person who reported an item through email
- Report a lost or found item without signing in
- Optional photo upload (stored on Cloudinary)
- No public registration required

### Admin
- Login page not linked from the public site
- Dashboard with item and claim statistics
- Manage item status and delete items
- Review, approve, reject, or delete claims
- Manage users and admin roles
- Admin-only access enforced on both the frontend and the API

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Frontend | HTML5, CSS3, vanilla JavaScript |
| Backend | Vercel Serverless Functions (Node.js) |
| Database | MySQL-compatible cloud database (e.g. TiDB Cloud) |
| Authentication | JWT stored in an HttpOnly cookie, bcrypt password hashing |
| Image storage | Cloudinary |
| Deployment | Vercel |

### Do I need separate backend and frontend projects?

No. This is intentionally a single project:

- `config/public` is the static frontend.
- `config/api` is the serverless backend.
- Vercel deploys both from the same repository.
- There is no separate Express server, database server, or frontend host to maintain.

---

## Project Structure

```text
README.md
config/
  .gitignore
  .env.example
  package.json
  package-lock.json
  schema.sql
  vercel.json

  api/
    _lib/
      auth.js         JWT session helpers, password verification
      db.js           MySQL connection pool
      env.js          Local .env loader
      upload.js       Multipart parsing and Cloudinary uploads
    admin.js          Admin-only management API
    auth.js           Admin login, logout, and session status
    items.js          Public item listing and reporting

  public/
    admin/            Admin dashboard pages and styles
    js/common.js      Shared frontend helpers
    index.html        Public home page
    admin.html        Hidden admin login page
    style.css         Global styles
    cit_logo.png
    logo.ico
```
