import { User } from "../models/user.model.js";
import redisClient from "../config/redis.js";

const CACHE_TTL = 3600; // 1 hour TTL in seconds

// Get all users (Cached)
export const getUsers = async (req, res) => {
  const cacheKey = "users:all";

  try {
    // 1. Check Redis cache first
    const cachedUsers = await redisClient.get(cacheKey);

    if (cachedUsers) {
      console.log("Serving from Redis Cache [users:all]");
      res.setHeader("X-Cache", "HIT");
      return res.status(200).json(JSON.parse(cachedUsers));
    }

    // 2. Cache miss: Fetch from MongoDB
    console.log("Cache miss [users:all]. Fetching from MongoDB...");
    const users = await User.find();

    // 3. Save result to Redis cache
    await redisClient.set(cacheKey, JSON.stringify(users), { EX: CACHE_TTL });

    res.setHeader("X-Cache", "MISS");
    res.status(200).json(users);
  } catch (error) {
    res.status(500).json({ message: "Failed to fetch users", error: error.message });
  }
};

// Get single user by ID (Cached)
export const getUserById = async (req, res) => {
  const userId = req.params.id;
  const cacheKey = `users:${userId}`;

  try {
    // 1. Check Redis cache first
    const cachedUser = await redisClient.get(cacheKey);

    if (cachedUser) {
      console.log(`Serving from Redis Cache [${cacheKey}]`);
      res.setHeader("X-Cache", "HIT");
      return res.status(200).json(JSON.parse(cachedUser));
    }

    // 2. Cache miss: Fetch from MongoDB
    console.log(`Cache miss [${cacheKey}]. Fetching from MongoDB...`);
    const user = await User.findById(userId);

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    // 3. Save result to Redis cache
    await redisClient.set(cacheKey, JSON.stringify(user), { EX: CACHE_TTL });

    res.setHeader("X-Cache", "MISS");
    res.status(200).json(user);
  } catch (error) {
    res.status(500).json({ message: "Error fetching user", error: error.message });
  }
};

// Create a new user (Invalidate cache)
export const createUser = async (req, res) => {
  try {
    const { name, email, age } = req.body;
    const newUser = await User.create({ name, email, age });

    // Invalidate users:all cache
    await redisClient.del("users:all");
    console.log("Invalidated Redis cache [users:all]");

    res.status(201).json(newUser);
  } catch (error) {
    res.status(400).json({ message: "Failed to create user", error: error.message });
  }
};

// Update user by ID (Invalidate cache)
export const updateUser = async (req, res) => {
  const userId = req.params.id;
  try {
    const updatedUser = await User.findByIdAndUpdate(userId, req.body, {
      new: true,
      runValidators: true,
    });

    if (!updatedUser) {
      return res.status(404).json({ message: "User not found" });
    }

    // Invalidate users:all and specific user cache
    await redisClient.del(["users:all", `users:${userId}`]);
    console.log(`Invalidated Redis cache [users:all] and [users:${userId}]`);

    res.status(200).json(updatedUser);
  } catch (error) {
    res.status(400).json({ message: "Failed to update user", error: error.message });
  }
};

// Delete user by ID (Invalidate cache)
export const deleteUser = async (req, res) => {
  const userId = req.params.id;
  try {
    const deletedUser = await User.findByIdAndDelete(userId);

    if (!deletedUser) {
      return res.status(404).json({ message: "User not found" });
    }

    // Invalidate users:all and specific user cache
    await redisClient.del(["users:all", `users:${userId}`]);
    console.log(`Invalidated Redis cache [users:all] and [users:${userId}]`);

    res.status(200).json({ message: "User deleted successfully" });
  } catch (error) {
    res.status(500).json({ message: "Failed to delete user", error: error.message });
  }
};
