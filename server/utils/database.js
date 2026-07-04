import mongoose from 'mongoose';
import { logger } from './logger.js';

export async function connectDB() {
  const uri = process.env.MONGODB_URI || 'mongodb://localhost:27017/examai';

  // Temporary debug logs
  console.log("MONGODB_URI exists:", !!process.env.MONGODB_URI);
  console.log("URI starts with:", process.env.MONGODB_URI?.substring(0, 25));

  try {
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 5000,
      socketTimeoutMS: 45000,
    });

    logger.info(`MongoDB connected: ${mongoose.connection.host}`);

    mongoose.connection.on('disconnected', () => logger.warn('MongoDB disconnected'));
    mongoose.connection.on('error', (err) => logger.error('MongoDB error:', err));

  } catch (err) {
    logger.error('MongoDB connection failed:', err);
    throw err;
  }
}