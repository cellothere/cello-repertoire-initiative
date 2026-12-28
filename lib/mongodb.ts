import { MongoClient, type Db } from 'mongodb';
import { attachDatabasePool } from '@vercel/functions';

declare global {
  // Preserved across HMR reloads in development so we don't open a new pool on every edit.
  var _mongoClientPromise: Promise<MongoClient> | undefined;
}

/**
 * The free Atlas cluster (M0) allows 500 connections in all, and every Vercel function instance has its own
 * pool. With the driver's defaults (up to 100 connections each, idle ones never closed) a burst of traffic or a
 * deploy, when old and new instances overlap, used up most of that limit (Atlas alert, 2026-12-28). So each
 * instance keeps a small pool and closes connections after a few idle seconds; attachDatabasePool keeps the
 * instance alive long enough for that cleanup to happen before Vercel suspends it.
 */
const POOL_OPTIONS = { maxPoolSize: 10, minPoolSize: 0, maxIdleTimeMS: 10_000 };

/**
 * Lazily connect on first use rather than at import time, so that importing this
 * module (e.g. during `next build`) never opens a connection or throws when the
 * env var is missing.
 */
export function getMongoClient(): Promise<MongoClient> {
  if (!global._mongoClientPromise) {
    const uri = process.env.MONGODB_URI;
    if (!uri) {
      return Promise.reject(new Error('MONGODB_URI is not defined in environment variables'));
    }
    const client = new MongoClient(uri, POOL_OPTIONS);
    attachDatabasePool(client);
    global._mongoClientPromise = client.connect().catch((error) => {
      // Allow the next request to retry instead of caching a failed connection forever.
      global._mongoClientPromise = undefined;
      throw error;
    });
  }
  return global._mongoClientPromise;
}

export async function getDb(): Promise<Db> {
  return (await getMongoClient()).db('repertoire');
}
