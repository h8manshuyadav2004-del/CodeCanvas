import http from "http"
import { WebSocketServer } from "ws"
import { createClient } from "redis"
import requestRouter from "./routers/router";
import dotenv from "dotenv";
const { str10_36 } = require('hyperdyperid/lib/str10_36');
const { setupWSConnection } = require('y-websocket/bin/utils');

dotenv.config();

const server = http.createServer((req, res) => {
    const pathname = (req.url || "/").split("?")[0];
    if (pathname === "/health" || pathname === "/") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true }));
        return;
    }
    res.writeHead(404);
    res.end("Not found");
});
const wss = new WebSocketServer({ noServer: true });
const yjsWss = new WebSocketServer({ noServer: true });

const redisUrl = process.env.REDIS_URL;
if (!redisUrl) {
    console.warn("WARNING: REDIS_URL is not set; Redis clients will default to localhost.");
}

const pubSubClient = createClient({
    url: redisUrl
});
const publisherClient = createClient({
    url: redisUrl
});

const rooms: any = {};

function generateRoomId() {
    const id: string = str10_36();
    return id;
}

async function start_process() {
    console.log("inside");
    pubSubClient.on("error", (err) => {
        console.log("Redis PubSub Client Error", err);
    });
    publisherClient.on("error", (err) => {
        console.log("Redis Publisher Client Error", err);
    });

    wss.on("connection", async (ws, req) => {
        console.log("Connection Established");

        const queryParams = new URLSearchParams(req.url?.split("?")[1]);

        let roomId = queryParams.get("roomId")
        const userId = queryParams.get("id");
        const name = queryParams.get("name");

        if (!roomId || roomId === "" || !rooms[roomId]) {
            if (!roomId) roomId = generateRoomId();
            rooms[roomId] = [];

            ws.send(
                JSON.stringify({
                    isNewRoom: true,
                    type: "roomId",
                    roomId,
                    message: `Created new room with ID : ${roomId}`
                })
            );

            console.log(`Create new room with ID : ${roomId}`);
        } else {
            console.log(`Joining room with ID: ${roomId}`);

            ws.send(
                JSON.stringify({
                    isNewRoom: false,
                    type: "roomId",
                    roomId,
                    message: `Joined room with ID : ${roomId}`
                })
            )
        }

        rooms[roomId].push({ userId, ws, name });
        console.log("all room", rooms);

        if (userId && name) {
            await publisherClient.hSet(`room:${roomId}:users`, userId, name);
            // First user to join/create the room becomes owner (NX preserves owner across refresh)
            await publisherClient.set(`room:${roomId}:owner`, userId, { NX: true });
        }

        if (rooms[roomId].length === 1) {
            await pubSubClient.subscribe(roomId, (message) => {
                try {
                    const parsed = JSON.parse(message);
                    if (parsed.type === "broadcast") {
                        rooms[roomId]?.forEach((user: any) => {
                            if (user.userId !== parsed.excludeUserId && user.ws.readyState === 1) {
                                user.ws.send(JSON.stringify(parsed.data));
                            }
                        });
                    } else if (parsed.type === "direct") {
                        const targetUser = rooms[roomId]?.find((u: any) => u.userId === parsed.targetUserId);
                        if (targetUser && targetUser.ws.readyState === 1) {
                            targetUser.ws.send(JSON.stringify(parsed.data));
                        }
                    } else {
                        rooms[roomId]?.forEach((user: any) => {
                            if (user.ws.readyState === 1) {
                                user.ws.send(JSON.stringify({ type: "output", message: message }));
                            }
                        });
                    }
                } catch(e) {
                    rooms[roomId]?.forEach((user: any) => {
                        if (user.ws.readyState === 1) {
                            user.ws.send(JSON.stringify({ type: "output", message: message }));
                        }
                    });
                }
            });
        }

        const allUsersRaw = await publisherClient.hGetAll(`room:${roomId}:users`);
        const allUsers = Object.keys(allUsersRaw).map(id => ({ id, name: allUsersRaw[id] }));
        const ownerId = await publisherClient.get(`room:${roomId}:owner`);

        await publisherClient.publish(roomId, JSON.stringify({
            type: "broadcast",
            excludeUserId: null,
            data: { type: "users", users: allUsers, ownerId }
        }));

        ws.on('message', (message) => {
            let data;
            try {
                data = JSON.parse(message.toString());
            } catch (error) {
                console.error("Invalid JSON received:", message.toString());
                return;
            }


            // if (data.type === "requestToGetUsers") {
            //     const users = rooms[roomId].map((user: any) => ({
            //         id: user.userId,
            //         name: user.name,
            //     }));

            //     console.log("Request recived");

            //     rooms[roomId].forEach((user: any) => {
            //         user.ws.send(JSON.stringify({ type: "users", users: users }));
            //     });
            // }

            // if (data.type === 'requestForAllData') {
            //     const otherUser = rooms[roomId].find(
            //         (user: any) => user.userId !== userId
            //     );

            //     if (otherUser) {
            //         console.log("sending request to", otherUser.name);
            //         otherUser.ws.send(
            //             JSON.stringify({
            //                 type: "requestForAllData",
            //                 userId: userId,
            //             })
            //         );
            //     }
            // }

            // if (data.type === "code") {
            //     rooms[roomId].forEach((user: any) => {
            //         if (user.userId != userId) {
            //             user.ws.send(JSON.stringify({ type: "code", code: data.code }));
            //         }
            //     });
            // }

            // if (data.type === "input") {
            //     rooms[roomId].forEach((user: any) => {
            //         if (user.userId != userId) {
            //             user.ws.send(JSON.stringify({ type: "input", input: data.input }));
            //         }
            //     });
            // }

            // if (data.type === "language") {
            //     rooms[roomId].forEach((user: any) => {
            //         if (user.userId != userId) {
            //             user.ws.send(
            //                 JSON.stringify({ type: "language", language: data.language })
            //             );
            //         }
            //     });
            // }

            // if (data.type === "submitBtnStatus") {
            //     rooms[roomId].forEach((user: any) => {
            //         if (user.userId != userId) {
            //             user.ws.send(
            //                 JSON.stringify({
            //                     type: "submitBtnStatus",
            //                     value: data.value,
            //                     isLoading: data.isLoading,
            //                 })
            //             );
            //         }
            //     });
            // }

            // // handle user added
            // if (data.type === "users") {
            //     rooms[roomId].forEach((user: any) => {
            //         if (user.userId != userId) {
            //             user.ws.send(JSON.stringify({ type: "users", users: data.users }));
            //         }
            //     });
            // }

            // if (data.type === "allData") {
            //     rooms[roomId].forEach((user: any) => {
            //         if (user.userId === data.userId) {
            //             console.log("sending all data to", user.name, "and data is", data);

            //             user.ws.send(
            //                 JSON.stringify({
            //                     type: "allData",
            //                     code: data.code,
            //                     input: data.input,
            //                     language: data.language,
            //                     currentButtonState: data.currentButtonState,
            //                     isLoading: data.isLoading,
            //                 })
            //             );
            //         }
            //     });
            // }

            // if (data.type === "cursorPosition") {
            //     rooms[roomId].forEach((user: any) => {
            //         if (user.userId != userId) {
            //             user.ws.send(
            //                 JSON.stringify({
            //                     type: "cursorPosition",
            //                     cursorPosition: data.cursorPosition,
            //                     userId: userId,
            //                 })
            //             );
            //         }
            //     });
            // }

            const handler = requestRouter[data.type];
            if (handler) {
                handler(data, { userId, roomId, rooms, publisherClient });
            } else {
                console.warn(`Unknown message type: ${data.type}`);
            }
        });

        ws.on("close", async () => {
            if (!rooms[roomId]) return;

            rooms[roomId] = rooms[roomId].filter(
                (user: any) => user.ws !== ws
            );

            // Only remove user from Redis presence if no replacement socket for the same userId is still open
            const stillConnected = rooms[roomId].some((user: any) => user.userId === userId);
            if (userId && !stillConnected) {
                await publisherClient.hDel(`room:${roomId}:users`, userId);
                await publisherClient.hDel(`room:${roomId}:media`, userId);
            }

            const allUsersRaw = await publisherClient.hGetAll(`room:${roomId}:users`);
            const allUsers = Object.keys(allUsersRaw).map(id => ({ id, name: allUsersRaw[id] }));
            const ownerId = await publisherClient.get(`room:${roomId}:owner`);

            await publisherClient.publish(roomId, JSON.stringify({
                type: "broadcast",
                excludeUserId: null,
                data: { type: "users", users: allUsers, ownerId }
            }));

            if (rooms[roomId].length === 0) {
                delete rooms[roomId];
                pubSubClient.unsubscribe(roomId);
            }

            console.log("all room", rooms);
        })

    })

    wss.on("listening", () => {
        const addr: any = server.address();
        console.log(`Server listening on port ${addr.port}`);
    });
    

    yjsWss.on("connection", setupWSConnection);

    server.on("upgrade", (req, socket, head) => {
        try {
            const url = new URL(req.url || "/", "http://localhost");
            if (url.pathname === "/yjs" || url.pathname.startsWith("/yjs/")) {
                const strippedPath = url.pathname.replace(/^\/yjs/, "") || "/";
                req.url = `${strippedPath}${url.search}`;
                yjsWss.handleUpgrade(req, socket, head, (ws) => {
                    yjsWss.emit("connection", ws, req);
                });
            } else {
                wss.handleUpgrade(req, socket, head, (ws) => {
                    wss.emit("connection", ws, req);
                });
            }
        } catch (err) {
            console.error("WebSocket upgrade error:", err);
            socket.destroy();
        }
    });

    const WS_PORT = Number(process.env.PORT) || 5000;
    server.listen(WS_PORT, '0.0.0.0', () => {
        console.log(`WebSocket and Yjs server started on ${WS_PORT}`, server.address());
    });
}

async function main() {
    try {
        await pubSubClient.connect();
        await publisherClient.connect();
        await start_process();
        console.log("Redis Client connected");
    } catch (e) {
        console.log("Failed to connect to Redis", e);
    }
}

main();
