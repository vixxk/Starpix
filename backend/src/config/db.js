const mongoose = require('mongoose');

const connectDB = async () => {
  const mongoUri = process.env.MONGODB_URI;
  if (!mongoUri) {
    throw new Error('MONGODB_URI environment variable is missing in backend .env');
  }

  const options = {
    serverSelectionTimeoutMS: 10000,
    socketTimeoutMS: 45000,
  };
  // Only override dbName when explicitly configured so existing Atlas DBs are never silently switched
  if (process.env.MONGODB_DB_NAME && process.env.MONGODB_DB_NAME.trim()) {
    options.dbName = process.env.MONGODB_DB_NAME.trim();
  }

  const conn = await mongoose.connect(mongoUri, options);
  console.log(`[MongoDB] Connected to MongoDB: ${conn.connection.host} (db: ${conn.connection.name})`);
  return conn;
};

module.exports = connectDB;
