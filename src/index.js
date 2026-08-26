import express from "express"
import dotenv from "dotenv"
import { dbConnection } from "./config/db.js"
import { connectRedis } from "./config/redis.js"
import userRouter from "./routes/user.route.js"

dotenv.config()

const app = express()

// Middleware
app.use(express.json())

app.get("/", (req, res) => {
    res.send("Hello World!")
})

// Routes
app.use("/users", userRouter)

// Connect DB & Redis, then start server
const startServer = async () => {
    await dbConnection()
    await connectRedis()
    
    app.listen(process.env.PORT, () => {
        console.log(`Server running on port ${process.env.PORT}`)
    })
}

startServer()