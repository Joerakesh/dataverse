import mongoose from "mongoose";

interface MongoCache {
  conn: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
}

declare global {
  // eslint-disable-next-line no-var
  var mongooseCache: MongoCache | undefined;
}

const cached = global.mongooseCache ?? {
  conn: null,
  promise: null,
};

global.mongooseCache = cached;

export async function connectDB() {
  if (cached.conn) return cached.conn;

  if (!cached.promise) {
    // Resolve the URI when a request actually needs MongoDB. This keeps Next.js
    // build-time route discovery from failing simply because Preview env vars
    // are not present in the build container.
    const mongoUri = process.env.MONGODB_URI;
    if (!mongoUri) {
      throw new Error("MONGODB_URI is missing in environment variables");
    }

    cached.promise = mongoose.connect(mongoUri).catch((error) => {
      cached.promise = null;
      throw error;
    });
  }

  cached.conn = await cached.promise;

  // Migrate legacy uniqueness rules: phone numbers are contact details and
  // can be shared; event participation limits belong to participant IDs.
  const db = cached.conn.connection.db;
  if (db) {
    const participants = db.collection("participants");
    const registrations = db.collection("eventregistrations");
    await participants.dropIndex("mobile_1").catch((error: { code?: number }) => {
      if (error.code !== 27 && error.code !== 26) throw error;
    });
    await participants.createIndex({ mobile: 1 }, { name: "mobile_1" });
    await registrations.dropIndex("eventSlug_1_members.mobile_1").catch((error: { code?: number }) => {
      if (error.code !== 27 && error.code !== 26) throw error;
    });
    await registrations.createIndex(
      { eventSlug: 1, "members.participantId": 1 },
      {
        name: "eventSlug_1_members.participantId_1",
        unique: true,
        partialFilterExpression: { status: "confirmed" },
      },
    );
  }

  return cached.conn;
}
