import mongoose from "mongoose";

export const dbConnection = async () => {

    try {
        await mongoose.connect(process.env.MONGODB_URL)
        console.log("Mongodb connect")
    } catch (error) {
        console.error("MongoDB connect false", error)
        throw error
    }
}
