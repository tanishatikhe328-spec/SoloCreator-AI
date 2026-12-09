# SoloCreator.AI 🎯

AI-powered content generator for solo creators. This enhanced MCA mini-project keeps the original frontend design and adds MySQL-backed accounts and a personal content library.

## Existing content tools
- 5 platforms: Instagram, TikTok, YouTube, LinkedIn and Twitter/X
- 12 creator niches and 8 tones
- Captions, video scripts, hashtag strategies, 7-day calendars, hooks, profile bios, CTA packs, video ideas and meme captions
- Copy/download output and temporary recent-generation history

## Enhancements in this version
- User registration and login (bcrypt password hashing + JWT sessions)
- MySQL database integration
- Save generated content to a personal library
- View, edit, favourite and delete saved content (CRUD)
- Admin overview API (requires a user whose `role` is `admin`)
- API rate limiting, Helmet security headers, request-size limit and parameterized SQL queries
- Unified Groq AI provider for the local Express backend and Vercel generation function

## Requirements
- Node.js 18 or newer
- MySQL 8 or compatible MySQL server
- A Groq API key

## Local setup (recommended for MCA demonstration)

1. Install MySQL and create the database/tables:
   ```bash
   mysql -u root -p < database/schema.sql
   ```
2. Install project packages:
   ```bash
   npm install
   ```
3. Copy `.env.example` to `.env` and update the values:
   ```env
   PORT=3000
   NODE_ENV=development
   GROQ_API_KEY=your_groq_api_key
   JWT_SECRET=use_a_random_secret_of_at_least_32_characters
   DB_HOST=localhost
   DB_PORT=3306
   DB_USER=root
   DB_PASSWORD=your_mysql_password
   DB_NAME=solocreator
   ```
   Do not commit `.env` or share API keys. Use a long, private JWT secret.
4. Start the server:
   ```bash
   npm start
   ```
5. Open `http://localhost:3000`.

The first registered user receives the normal `user` role. To designate a trusted administrator for a classroom demo, run this SQL manually after registering that account:
```sql
UPDATE users SET role = 'admin' WHERE email = 'your-admin-email@example.com';
```

## API overview

| Method | Endpoint | Auth | Purpose |
|---|---|---:|---|
| GET | `/api/health` | No | Check server and MySQL connectivity |
| POST | `/api/auth/register` | No | Create account |
| POST | `/api/auth/login` | No | Login and receive JWT |
| GET | `/api/auth/me` | Yes | Current user profile |
| POST | `/api/generate` | No | Generate AI content |
| GET | `/api/content` | Yes | List current user's saved content |
| POST | `/api/content` | Yes | Save generated content |
| PUT | `/api/content/:id` | Yes | Edit content or favourite state |
| DELETE | `/api/content/:id` | Yes | Delete saved content |
| GET | `/api/admin/overview` | Admin | Total users and saved generations |

For protected endpoints, send `Authorization: Bearer <token>`.

## Database design

- `users`: account details, password hash and role.
- `generated_content`: generated text and metadata, linked to its owner by `user_id`.

Deleting a user cascades to their saved content. Passwords are never stored in plain text.

## Project structure

```text
Solocreator.AI-main/
├── api/generate.js
├── database/schema.sql
├── middleware/auth.js
├── public/index.html
├── .env.example
├── .gitignore
├── db.js
├── server.js
├── package.json
└── README.md
```

## Notes / limitations
- The project is configured for a traditional Node.js + MySQL deployment. A serverless host such as Vercel does not provide a local persistent MySQL server; deploy MySQL separately (for example, a managed MySQL provider) and configure its connection variables. The standalone Express app is the simplest demonstration setup.
- Email OTP files from the original archive are retained for reference but are not used by this username/password authentication flow. Their original in-memory OTP storage is not suitable for multi-instance production deployment.
- The admin dashboard UI and password-reset email workflow are not included in this enhancement; only the protected admin overview API is provided.
- Never expose database credentials, `GROQ_API_KEY`, or `JWT_SECRET` in frontend code.

## Academic project modules
Authentication, AI generation/API integration, database CRUD, content management, admin statistics, input validation and testing.
