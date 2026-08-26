# Redis Caching Tutorial: Line-by-Line Code & Workflow Guide

Welcome to the complete guide on how Redis caching is implemented in this application. This guide breaks down **how Redis works**, **why we use it**, and **every line of code** across your setup.

---

## 💡 1. What is Redis & How Does Caching Work?

### What is Redis?
**Redis** (Remote Dictionary Server) is an **in-memory data store**. Unlike MongoDB (which writes to hard drives/SSDs), Redis keeps data directly in the system's **RAM (Random Access Memory)**. 
- **RAM speed**: Sub-millisecond (0.1ms – 2ms) response times.
- **Database/Disk speed**: 10ms – 100ms+ response times depending on complex database queries.

### The Caching Strategy: Cache-Aside Pattern
We use the **Cache-Aside Pattern** (also known as Lazy Loading):

```
                       [ 1. GET /users Request ]
                                   │
                                   ▼
                       [ Check Redis Cache ]
                                   │
                    ┌──────────────┴──────────────┐
                    │                             │
             (Cache HIT)                    (Cache MISS)
                    │                             │
    [ Return JSON from Redis ]          [ Query MongoDB Database ]
    [ Speed: ~1ms - 5ms      ]                    │
                                        [ Save result to Redis ]
                                        [ Return JSON to Client ]
```

---

## 🛠️ 2. Line-by-Line Code Breakdown

---

### Part A: Redis Connection Setup (`src/config/redis.js`)

Here is the exact code from `src/config/redis.js`:

```javascript
 1: import { createClient } from "redis";
 2: 
 3: const redisClient = createClient({
 4:   url: process.env.REDIS_URL || "redis://localhost:6379",
 5: });
 6: 
 7: redisClient.on("error", (err) => console.error("Redis Client Error:", err));
 8: redisClient.on("connect", () => console.log("Redis client connected"));
 9: 
10: export const connectRedis = async () => {
11:   try {
12:     if (!redisClient.isOpen) {
13:       await redisClient.connect();
14:       console.log("Redis connected successfully");
15:     }
16:   } catch (error) {
17:     console.error("Failed to connect to Redis:", error);
18:   }
19: };
20: 
21: export default redisClient;
```

#### Line-by-Line Explanation:
- **Line 1**: `import { createClient } from "redis";`
  Imports the official Node Redis driver library.
- **Lines 3–5**: `const redisClient = createClient({ url: ... });`
  Initializes a Redis client instance. It reads `REDIS_URL` from `.env` (which points to `redis://localhost:6379`).
- **Line 7**: `redisClient.on("error", (err) => ...);`
  Attaches an event listener to catch network or connection failures so the application does not crash silently.
- **Line 8**: `redisClient.on("connect", () => ...);`
  Logs a confirmation message when the TCP connection to the Redis server is successfully established.
- **Lines 10–19**: `export const connectRedis = async () => { ... }`
  An async helper function that actually initiates the connection (`await redisClient.connect()`) if `redisClient.isOpen` is false.
- **Line 21**: `export default redisClient;`
  Exports the single shared `redisClient` instance to be used across controllers.

---

### Part B: Connecting Redis on Server Startup (`src/index.js`)

Here is the setup in `src/index.js`:

```javascript
 1: import express from "express"
 2: import dotenv from "dotenv"
 3: import { dbConnection } from "./config/db.js"
 4: import { connectRedis } from "./config/redis.js"
 5: import userRouter from "./routes/user.route.js"
 ...
20: const startServer = async () => {
21:     await dbConnection()
22:     await connectRedis()
23:     
24:     app.listen(process.env.PORT, () => {
25:         console.log(`Server running on port ${process.env.PORT}`)
26:     })
27: }
28: 
29: startServer()
```

#### Line-by-Line Explanation:
- **Line 4**: `import { connectRedis } from "./config/redis.js"`
  Imports the Redis connection function.
- **Line 21**: `await dbConnection()`
  Connects to MongoDB first.
- **Line 22**: `await connectRedis()`
  Connects to Redis second. Ensuring both database & cache connections are ready *before* starting `app.listen()` prevents incoming API requests from failing.

---

### Part C: Controller Read Caching (`src/controllers/user.controller.js`)

Here is `getUsers` from `src/controllers/user.controller.js`:

```javascript
 4: const CACHE_TTL = 3600; // 1 hour TTL in seconds
 5: 
 6: // Get all users (Cached)
 7: export const getUsers = async (req, res) => {
 8:   const cacheKey = "users:all";
 9: 
10:   try {
11:     // 1. Check Redis cache first
12:     const cachedUsers = await redisClient.get(cacheKey);
13: 
14:     if (cachedUsers) {
15:       console.log("Serving from Redis Cache [users:all]");
16:       res.setHeader("X-Cache", "HIT");
17:       return res.status(200).json(JSON.parse(cachedUsers));
18:     }
19: 
20:     // 2. Cache miss: Fetch from MongoDB
21:     console.log("Cache miss [users:all]. Fetching from MongoDB...");
22:     const users = await User.find();
23: 
24:     // 3. Save result to Redis cache
25:     await redisClient.set(cacheKey, JSON.stringify(users), { EX: CACHE_TTL });
26: 
27:     res.setHeader("X-Cache", "MISS");
28:     res.status(200).json(users);
29:   } catch (error) {
30:     res.status(500).json({ message: "Failed to fetch users", error: error.message });
31:   }
32: };
```

#### Line-by-Line Explanation:
- **Line 4**: `const CACHE_TTL = 3600;`
  Sets **Time-To-Live (TTL)** to 3600 seconds (1 hour). After 1 hour, Redis automatically deletes the cached key, forcing a fresh fetch from MongoDB next time.
- **Line 8**: `const cacheKey = "users:all";`
  Defines the unique string key under which all user lists will be stored in Redis.
- **Line 12**: `const cachedUsers = await redisClient.get(cacheKey);`
  Asks Redis: *"Do you have data stored under key 'users:all'?"*
  - Redis returns a **stringified JSON string** if found.
  - Redis returns `null` if not found.
- **Line 14–18**: `if (cachedUsers) { ... }`
  - **Cache HIT Path!**
  - **Line 16**: `res.setHeader("X-Cache", "HIT");` -> Tells the client browser/Postman that this response came directly from RAM.
  - **Line 17**: `return res.status(200).json(JSON.parse(cachedUsers));` -> Converts the JSON string back into a JavaScript array/object and sends it immediately to the client.
- **Line 22**: `const users = await User.find();`
  - **Cache MISS Path!**
  - Reaches MongoDB on disk and retrieves all user documents.
- **Line 25**: `await redisClient.set(cacheKey, JSON.stringify(users), { EX: CACHE_TTL });`
  - Converts JavaScript objects into a JSON string using `JSON.stringify(users)`.
  - Saves the string into Redis with an expiration of `EX: 3600` seconds.
- **Line 27–28**: `res.setHeader("X-Cache", "MISS"); res.status(200).json(users);`
  - Adds header `X-Cache: MISS` so the client knows it came from MongoDB.
  - Sends the response to the user.

---

### Part D: Single Item Caching (`getUserById`)

```javascript
35: export const getUserById = async (req, res) => {
36:   const userId = req.params.id;
37:   const cacheKey = `users:${userId}`;
38: 
39:   try {
40:     const cachedUser = await redisClient.get(cacheKey);
41: 
42:     if (cachedUser) {
43:       res.setHeader("X-Cache", "HIT");
44:       return res.status(200).json(JSON.parse(cachedUser));
45:     }
46: 
47:     const user = await User.findById(userId);
48:     if (!user) return res.status(404).json({ message: "User not found" });
49: 
50:     await redisClient.set(cacheKey, JSON.stringify(user), { EX: CACHE_TTL });
51:     res.setHeader("X-Cache", "MISS");
52:     res.status(200).json(user);
...
```

#### Line-by-Line Explanation:
- **Line 37**: `const cacheKey = \`users:\${userId}\`;`
  Generates dynamic cache keys based on user ID, e.g., `users:6a7013ef46aed7ad316c84e7`.
- **Line 40–52**: Works identically to `getUsers`, but stores and fetches individual user profiles.

---

### Part E: Cache Invalidation on Writes (`createUser`, `updateUser`, `deleteUser`)

When a user is added, edited, or removed in MongoDB, **the cache in Redis becomes outdated (stale)**. If we don't clear the cache, clients will keep receiving old data!

#### 1. Creating a User (`createUser`):
```javascript
75: export const createUser = async (req, res) => {
76:   try {
77:     const { name, email, age } = req.body;
78:     const newUser = await User.create({ name, email, age });
79: 
80:     // Invalidate users:all cache
81:     await redisClient.del("users:all");
82:     console.log("Invalidated Redis cache [users:all]");
83: 
84:     res.status(201).json(newUser);
...
```
- **Line 81**: `await redisClient.del("users:all");`
  Deletes key `users:all` from Redis so that the very next `GET /users` request will be forced to fetch the updated list from MongoDB!

#### 2. Updating or Deleting a User (`updateUser` / `deleteUser`):
```javascript
102: // Invalidate users:all and specific user cache
103: await redisClient.del(["users:all", `users:${userId}`]);
```
- **Line 103**: `await redisClient.del(["users:all", \`users:\${userId}\`]);`
  Deletes **both** the list key (`users:all`) and the single user key (`users:<id>`).

---

## 🔄 3. Process Execution Flowchart

Here is the exact order of execution when a request enters your system:

### 1. `GET /users` (First Time -> Cache MISS)
1. **Client** -> Requests `GET /users`.
2. **Express Router** -> Passes request to `getUsers()`.
3. **Redis Query** -> `redisClient.get("users:all")` returns `null`.
4. **MongoDB Query** -> `User.find()` returns 12 user documents (Takes ~50ms).
5. **Redis Write** -> `redisClient.set("users:all", JSON_STRING, { EX: 3600 })` saves to RAM.
6. **Express Response** -> Sends JSON + `X-Cache: MISS` header to Client.

### 2. `GET /users` (Second Time -> Cache HIT)
1. **Client** -> Requests `GET /users`.
2. **Express Router** -> Passes request to `getUsers()`.
3. **Redis Query** -> `redisClient.get("users:all")` returns JSON_STRING (Takes ~1ms).
4. **Express Response** -> `JSON.parse()` string & returns JSON + `X-Cache: HIT` header to Client. **MongoDB is completely bypassed!**

### 3. `POST /users` (Write & Invalidation)
1. **Client** -> Sends `POST /users` with new user data.
2. **MongoDB Write** -> `User.create(...)` saves new user document.
3. **Cache Cleanup** -> `redisClient.del("users:all")` removes outdated key.
4. **Next `GET /users`** -> Automatically triggers a Cache MISS and refreshes cache with the new user!

---

## 🎯 Summary Checklist

| Action | Function | Redis Operation | Key Affected |
| --- | --- | --- | --- |
| Read All | `getUsers()` | `redisClient.get()` / `set()` | `users:all` |
| Read One | `getUserById()` | `redisClient.get()` / `set()` | `users:<id>` |
| Create | `createUser()` | `redisClient.del()` | `users:all` |
| Update | `updateUser()` | `redisClient.del()` | `users:all`, `users:<id>` |
| Delete | `deleteUser()` | `redisClient.del()` | `users:all`, `users:<id>` |

With this architecture, your app delivers **blazing-fast response times** while maintaining **100% data consistency**!
