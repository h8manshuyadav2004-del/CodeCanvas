import dns from "dns";
import express from "express";
import { createClient } from "redis";
import cors from 'cors'
import dotenv from 'dotenv';
import { executeCode } from "./executor";

dns.setDefaultResultOrder("ipv4first");
dotenv.config();

const app = express();

app.use(express.json());
app.use(cors());

const redisUrl = process.env.REDIS_URL;
if (!redisUrl) {
    console.warn("WARNING: REDIS_URL is not set; Redis client will default to localhost.");
}

const redisClient = createClient({
    url: redisUrl
});

redisClient.on("error", (err) => console.log("Redis Client Error", err));

app.get('/', (req, res) => {
    res.send('Hello World!');
})

app.get('/health', (req, res) => {
    res.status(200).json({ ok: true, mode: process.env.EXECUTION_MODE === "api" ? "api" : "docker" });
})

async function handleApiExecution(params: {
    code: string;
    language: string;
    roomId: string;
    input?: string;
}) {
    const { code, language, roomId, input } = params;
    try {
        const result = await executeCode({ code, language, input });
        await redisClient.publish(roomId, result);
    } catch (err) {
        console.error(`Failed API execution or Redis publish for room ${roomId}:`, err);
        try {
            await redisClient.publish(roomId, "Error: Failed to deliver execution output.");
        } catch (pubErr) {
            console.error(`Failed fallback error publish for room ${roomId}:`, pubErr);
        }
    }
}

app.post('/submit', async (req, res) => {
    const { code, language, roomId, input } = req.body;

    const submissionId = `submission-${Date.now()}-${roomId}`
    console.log(`Received submission from user ${roomId}`);

    if (process.env.EXECUTION_MODE === "api") {
        if (!roomId || typeof code !== "string" || typeof language !== "string") {
            res.status(400).send("Invalid submission payload");
            return;
        }
        res.status(200).send("Submission received");
        handleApiExecution({ code, language, roomId, input: input || "" }).catch((err) => {
            console.error("Unhandled API execution error:", err);
        });
        return;
    }

    try {
        await redisClient.lPush("problems", JSON.stringify({ code, language, roomId, submissionId, input }));

        console.log(
            `Submission pushed to Redis for: ${roomId}  and problem id: ${submissionId}`
        );

        res.status(200).send("Submission received and stored");
    } catch (err) {
        console.log(err);
        res.status(500).send("Failed to store submission");
    }
})

const PORT = Number(process.env.PORT) || 3000;
const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Express Server Listening on port ${PORT}`);
});


async function main() {
    try {
        await redisClient.connect();
        console.log("Redis Client Connected");
    } catch (error) {
        console.log("Failed to connect to Redis", error);
    }
}


main();

