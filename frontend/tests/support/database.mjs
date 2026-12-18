#!/usr/bin/env node
// Create or drop a throwaway Postgres database.
// Usage: node database.mjs <create|drop> <adminDatabaseUrl> <name>
// The admin URL must point at a database that exists (for example `postgres`).
import pg from 'pg'

const [command, adminUrl, name] = process.argv.slice(2)

if (!['create', 'drop'].includes(command ?? '') || !adminUrl || !/^[a-z0-9_]+$/.test(name ?? '')) {
  console.error('usage: database.mjs <create|drop> <adminDatabaseUrl> <name>')
  process.exit(2)
}

const client = new pg.Client({ connectionString: adminUrl })
await client.connect()
try {
  await client.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`)
  if (command === 'create') {
    await client.query(`CREATE DATABASE "${name}"`)
  }
} finally {
  await client.end()
}
