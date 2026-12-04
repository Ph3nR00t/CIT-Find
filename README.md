# CIT-FIND

![Project Screenshot](public/cit_logo.png)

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
CIT-FIND
├── README.md                  ──► Project overview and setup guide
└── config/
    ├── .gitignore             ──► Files excluded from version control
    ├── .env.example           ──► Environment variable template
    ├── package.json           ──► Dependencies and scripts
    ├── package-lock.json      ──► Locked dependency versions
    ├── schema.sql             ──► Database schema
    ├── vercel.json            ──► Vercel deployment config
    │
    ├── api/                   ──► Backend (serverless API)
    │   ├── _lib/              ──► Shared backend helpers
    │   │   ├── auth.js        ──► JWT session helpers, password verification
    │   │   ├── db.js          ──► MySQL connection pool
    │   │   ├── env.js         ──► Local .env loader
    │   │   └── upload.js      ──► Multipart parsing and Cloudinary uploads
    │   ├── admin.js           ──► Admin-only management API
    │   ├── auth.js            ──► Admin login, logout, and session status
    │   └── items.js           ──► Public item listing and reporting
    │
    └── public/                ──► Frontend (static files)
        ├── admin/             ──► Admin dashboard pages and styles
        ├── js/
        │   └── common.js      ──► Shared frontend helpers
        ├── index.html         ──► Public home page
        ├── admin.html         ──► Hidden admin login page
        ├── style.css          ──► Global styles
        ├── cit_logo.png       ──► Site logo
        └── logo.ico           ──► Browser favicon
```

> **Important:** Vercel must be configured with **Root Directory = `config`**. Without that setting, Vercel will look for `package.json` and `api/` in the repository root and the deployment will fail.

`config/vercel.json` sets `outputDirectory` to `public`, so the static site is served from `config/public` while the functions in `config/api` are deployed as serverless endpoints.

---

## Getting Started

### 1. Enter the app directory

```bash
cd config
```

### 2. Install dependencies

```bash
npm install
```

### 3. Create the database

Run `schema.sql` against your MySQL-compatible database:

```bash
mysql -h <host> -u <user> -p < schema.sql
```

This creates the `users`, `items`, and `claims` tables.

### 4. Configure environment variables

Copy `.env.example` to `.env` and fill in the values:

```bash
cp .env.example .env
```

| Variable | Description |
| --- | --- |
| `DB_HOST` | Database host |
| `DB_PORT` | Database port (usually `4000` for TiDB Cloud) |
| `DB_USER` | Database username |
| `DB_PASSWORD` | Database password |
| `DB_NAME` | Database name (default: `cit_find_db`) |
| `DB_SSL` | Set to `false` to disable SSL |
| `JWT_SECRET` | Long random secret used to sign session cookies |
| `CLOUDINARY_CLOUD_NAME` | Cloudinary cloud name |
| `CLOUDINARY_API_KEY` | Cloudinary API key |
| `CLOUDINARY_API_SECRET` | Cloudinary API secret |

`.env` and `.env.local` are ignored by Git and must never be committed.

### 5. Create the admin account

Only admin accounts can sign in. Generate a bcrypt password hash:

```bash
node -e "console.log(require('bcryptjs').hashSync('ChooseAStrongPassword', 10))"
```

Then run this SQL once, replacing the hash and email:

```sql
INSERT INTO users (fullname, email, password, user_type, is_verified)
VALUES ('CIT-FIND Admin', 'admin@cit.edu', '<BCRYPT_HASH>', 'admin', 1);
```

### 6. Run locally

From inside `config/`:

```bash
npx vercel dev
```

The public site is available at `http://localhost:3000/`.
The admin login is available at `http://localhost:3000/admin`.

---

## Deployment on Vercel

1. Push the repository to GitHub.
2. Import the project into Vercel.
3. In **Project Settings → Build and Deployment → Root Directory**, enter `config` and click **Save**.
4. Add all environment variables from the table above in **Project Settings → Environment Variables**.
5. Set **Framework Preset** to **Other** and leave the **Build Command** empty (this project has no build step).
6. Deploy or redeploy. Changing the Root Directory only applies to the next deployment, so an existing deployment will not pick it up automatically.

No build command is required. Vercel serves `config/public` and deploys the files in `config/api` as serverless functions.

### Why `/` returns 404

If `https://<project>.vercel.app/` returns `NOT_FOUND` but `https://<project>.vercel.app/config/public/` loads, the project is still using the repository root as its Root Directory. Fix it in **Project Settings → Build and Deployment → Root Directory** and redeploy.

---

## Clean URLs

`config/vercel.json` enables `cleanUrls`, so pages are served without the `.html` extension:

| Page | URL |
| --- | --- |
| Public home | `/` |
| Admin login | `/admin` |
| Admin dashboard | `/admin/dashboard` |
| Manage items | `/admin/manage_items` |
| Manage claims | `/admin/manage_claims` |
| Manage users | `/admin/manage_users` |

Old `/login` and `/login.html` links redirect to `/admin`. Old `/register` links redirect to the public home page. The admin login also sends `X-Robots-Tag: noindex, nofollow` so search engines do not index it.

---

## Public vs Admin Behavior

- **Guests** can view and search items, open item details, and submit reports.
- **Guests cannot sign in** — the API rejects non-admin accounts even if valid credentials are supplied.
- **Admins** can sign in at `/admin` and receive an HttpOnly session cookie.
- **Admin pages** call `requireAuth({ adminOnly: true })` and redirect unauthorized visitors.
- **Admin APIs** verify `user_type === 'admin'` on every request.

Public reports are stored with `user_id = NULL`, which is why no public account is required.

---

## Security

The deployed app includes the following safeguards:

- **Hashed passwords.** Admin passwords use bcrypt. Any legacy unsalted MD5 hash is compared in constant time and automatically re-hashed with bcrypt on the next successful login.
- **Database-verified sessions.** A signed cookie is not trusted on its own. Every admin API request re-reads the account from the database, so a demoted or deleted admin loses access immediately even if their token has not expired. Sessions last 24 hours.
- **No public registration.** Only `user_type = 'admin'` accounts can sign in, and `is_verified` must be `1`.
- **CSRF protection.** Session cookies use `HttpOnly`, `SameSite=Lax`, and `Secure` in production, and state-changing requests must come from the same origin.
- **Login and report rate limiting.** Login attempts are limited per IP and per email, and public reports are limited per IP. This is best-effort in-memory limiting on serverless functions; add Vercel Firewall / WAF rules for hard enforcement under sustained attack.
- **Strict input validation.** Item fields have length caps, emails are validated, categories are whitelisted, and numeric IDs are checked before SQL executes.
- **Safe image uploads.** Only JPEG, PNG, WebP, and GIF are accepted, and files are checked by their binary signature, not just the browser-supplied MIME type. SVG and other active content are rejected. Cloudinary also enforces the allowed formats.
- **XSS-safe rendering.** All user-controlled text is HTML-escaped, including quotes, before it reaches the DOM (including HTML attributes such as `alt="..."`).
- **Security headers.** `config/vercel.json` sets a Content Security Policy, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, HSTS, and related headers. Admin pages also send `X-Robots-Tag: noindex, nofollow`.
- **No secrets in Git.** `.env` and `.vercel` are ignored; the repository only tracks `.env.example` with placeholder values.

> The Content Security Policy currently allows inline scripts because the HTML pages use inline handlers. Moving those handlers to external files would allow a stricter `script-src` without `'unsafe-inline'`.

---

## Notes

- Public reporting is intentionally unauthenticated. Add rate limiting or spam protection if the site receives abusive traffic.
- Image uploads require Cloudinary to be configured.
- The `claims` table and admin claim review pages are retained for managing existing or manually created claims.
- Registration is disabled by design.
- The repository root contains only this README and the `config/` folder.
