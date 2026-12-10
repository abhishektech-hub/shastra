# MySQL setup and deployment

The application uses MySQL through Spring JDBC. It creates the required tables automatically from `src/main/resources/schema.sql` when the Spring Boot app starts.

## 1. Create a MySQL database

Create an empty database named `shastra_db` on a MySQL server. MySQL Workbench is a database client; the MySQL server itself must be running and reachable by the deployed application.

## 2. Configure the deployment environment

In the hosting service (for example, Render), add these environment variables using the connection details supplied by your MySQL hosting provider:

- `DB_HOST`: MySQL server hostname
- `DB_PORT`: MySQL port (usually 3306)
- `DB_NAME`: existing database name (for example, `shastra_db`)
- `DB_USERNAME`: database username
- `DB_PASSWORD`: database password
- `DB_SSL_MODE`: provider-required SSL mode (default is `PREFERRED`)
- `AI_API_KEY`: Gemini API key (needed for AI responses)

Never commit database passwords or API keys to GitHub. Do not use `localhost` for a hosted deployment unless MySQL runs inside the same deployment container (normally it does not).

## 3. Deploy and verify

Redeploy the service after setting the variables. On startup, Spring Boot runs the schema script and creates the `conversations`, `chat_messages`, and `feedback` tables if they do not exist.

Open `/api/db-health` on the deployed app. The expected response is `Database connected successfully!`. If it fails, check the deployment logs and confirm the hostname, port, database name, credentials, network access, and SSL mode.

## Stored data

- Each user and assistant chat message is stored in `chat_messages`.
- Conversation and branch identifiers are stored in `conversations`.
- Submitted ratings and comments are stored in `feedback`.
- The browser keeps the active conversation ID in local storage and requests its history on reload.
