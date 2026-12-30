# F1 Race Hub Backend

Node.js + Express + TypeScript + PostgreSQL (Prisma ORM) backend for F1 Race Hub.

## Prerequisites

- **Node.js** >= 20
- **PostgreSQL** >= 14 running locally or accessible via `DATABASE_URL`

## Environment Configuration

Copy `.env.example` to `.env` and set your PostgreSQL connection string:

```env
NODE_ENV=development
PORT=4000
APP_NAME=f1-hub-backend
FRONTEND_URL=http://localhost:5173
MAINTENANCE_MODE=false
DATABASE_URL="postgresql://USER:PASSWORD@HOST:PORT/DATABASE?schema=public"
```

## Database Setup (PostgreSQL + Prisma)

1. Install dependencies:
   ```bash
   npm install
   ```
2. Generate the Prisma Client:
   ```bash
   npx prisma generate
   ```
3. Run the initial database migration (requires a running PostgreSQL server):
   ```bash
   npx prisma migrate dev --name init
   ```

## Running the Backend

```bash
npm run dev        # Start development server with tsx
npm run typecheck  # Run TypeScript compiler check
npm run build      # Compile TypeScript to dist/
npm start          # Run compiled production build
```

## Running Tests

```bash
npm run test:fs          # Node.js FS utility tests
npm run test:services    # MVC service-layer unit tests
npm run test:http        # Express HTTP endpoint tests
npm run test:middleware  # Express middleware tests
npm run test:db          # PostgreSQL + Prisma integration tests (requires running DB)
```
