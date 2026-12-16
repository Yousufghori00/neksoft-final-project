
import { MongoClient, GridFSBucket } from "mongodb";

const globalForMongo = globalThis;

export async function getMongo() {
  const uri = process.env.MONGODB_URI;

  if (!uri) {
    throw new Error(
      "MongoDB storage is not configured. Set MONGODB_URI."
    );
  }

  if (!globalForMongo.__neksoftMongoClientPromise) {
    const client = new MongoClient(uri, {
      maxPoolSize: 10,
      minPoolSize: 0,
      serverSelectionTimeoutMS: 15000,
      connectTimeoutMS: 15000,
      socketTimeoutMS: 45000,
      retryWrites: true,
    });

    globalForMongo.__neksoftMongoClientPromise = client
      .connect()
      .then((connectedClient) => {
        console.log("[CMS storage] MongoDB connected successfully");
        return connectedClient;
      })
      .catch((error) => {
        delete globalForMongo.__neksoftMongoClientPromise;

        console.error("[CMS storage] MongoDB connection failed:", {
          name: error?.name,
          code: error?.code,
          message: error?.message,
        });

        throw error;
      });
  }

  let client;

  try {
    client = await globalForMongo.__neksoftMongoClientPromise;
  } catch (error) {
    const wrapped = new Error(
      "Unable to connect to MongoDB Atlas. Check MONGODB_URI and network access."
    );

    wrapped.status = 503;
    wrapped.cause = error;

    throw wrapped;
  }

  try {
    const dbName = process.env.MONGODB_DB;

    return dbName
      ? client.db(dbName)
      : client.db();
  } catch (error) {
    console.error("[CMS storage] Database selection failed:", error);

    throw new Error("MongoDB database selection failed.");
  }
}

export async function getGridFSBucket() {
  const db = await getMongo();

  return new GridFSBucket(db, {
    bucketName: "neksoft_cms_files",
    chunkSizeBytes: 256 * 1024, 
  });
}
 