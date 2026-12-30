import { GoogleGenerativeAI } from "@google/generative-ai";
import dotenv from "dotenv";

dotenv.config();

const genAI = process.env.GEMINI_API_KEY ? new GoogleGenerativeAI(process.env.GEMINI_API_KEY) : null;

export type MessageTypes =
    | "requestToGetUsers"
    | "requestForAllData"
    | "code"
    | "input"
    | "language"
    | "submitBtnStatus"
    | "users"
    | "allData"
    | "cursorPosition"
    | "webrtc_offer"
    | "webrtc_answer"
    | "webrtc_ice_candidate"
    | "chat_message"
    | "whiteboard_stroke"
    | "whiteboard_clear"
    | "whiteboard_cursor"
    | "request_whiteboard_history"
    | "media_state"
    | "request_media_states"
    | "kick_user"
    | "leave_room"
    | "ask_ai"

interface MessageHandler {
    ( data: any, context: { userId: string | null, roomId: string, rooms: any, publisherClient: any }): void;
}

const requestRouter: Record<string, MessageHandler> = {
    requestToGetUsers: async ( data, { userId, roomId, rooms, publisherClient }) => {
        const allUsersRaw = await publisherClient.hGetAll(`room:${roomId}:users`);
        const allUsers = Object.keys(allUsersRaw).map(id => ({ id, name: allUsersRaw[id] }));
        const ownerId = await publisherClient.get(`room:${roomId}:owner`);

        publisherClient.publish(roomId, JSON.stringify({
            type: "broadcast",
            excludeUserId: null,
            data: { type: "users", users: allUsers, ownerId }
        }));
    },
    
    requestForAllData: ( data, { userId, roomId, rooms, publisherClient }) => {
        const otherUser = rooms[roomId]?.find((user: any) => user.userId !== userId);
        if (otherUser) {
            publisherClient.publish(roomId, JSON.stringify({
                type: "direct",
                targetUserId: otherUser.userId,
                data: { type: "requestForAllData", userId: userId }
            }));
        }
    },

    code: (data, { userId, roomId, rooms, publisherClient }) => {
        publisherClient.publish(roomId, JSON.stringify({
            type: "broadcast", excludeUserId: userId, data: { type: "code", code: data.code }
        }));
    },

    input: ( data, { userId, roomId, rooms, publisherClient }) => {
        publisherClient.publish(roomId, JSON.stringify({
            type: "broadcast", excludeUserId: userId, data: { type: "input", input: data.input }
        }));
    },

    language: (data, { userId, roomId, rooms, publisherClient }) => {
        publisherClient.publish(roomId, JSON.stringify({
            type: "broadcast", excludeUserId: userId, data: { type: "language", language: data.language }
        }));
    },

    submitBtnStatus: (data, { userId, roomId, rooms, publisherClient }) => {
        publisherClient.publish(roomId, JSON.stringify({
            type: "broadcast", excludeUserId: userId, data: {
                type: "submitBtnStatus",
                value: data.value,
                isLoading: data.isLoading,
            }
        }));
    },

    users: ( data, { userId, roomId, rooms, publisherClient }) => {
        publisherClient.publish(roomId, JSON.stringify({
            type: "broadcast", excludeUserId: userId, data: { type: "users", users: data.users }
        }));
    },

    allData: ( data, { userId, roomId, rooms, publisherClient }) => {
        publisherClient.publish(roomId, JSON.stringify({
            type: "direct", targetUserId: data.userId, data: {
                type: "allData",
                code: data.code,
                input: data.input,
                language: data.language,
                currentButtonState: data.currentButtonState,
                isLoading: data.isLoading,
            }
        }));
    },

    cursorPosition: ( data, { userId, roomId, rooms, publisherClient }) => {
        publisherClient.publish(roomId, JSON.stringify({
            type: "broadcast", excludeUserId: userId, data: {
                type: "cursorPosition",
                cursorPosition: data.cursorPosition,
                userId: userId,
            }
        }));
    },

    webrtc_offer: (data, { userId, roomId, rooms, publisherClient }) => {
        publisherClient.publish(roomId, JSON.stringify({
            type: "direct", targetUserId: data.targetUserId, data: {
                type: "webrtc_offer",
                offer: data.offer,
                senderId: userId
            }
        }));
    },

    webrtc_answer: (data, { userId, roomId, rooms, publisherClient }) => {
        publisherClient.publish(roomId, JSON.stringify({
            type: "direct", targetUserId: data.targetUserId, data: {
                type: "webrtc_answer",
                answer: data.answer,
                senderId: userId
            }
        }));
    },

    webrtc_ice_candidate: (data, { userId, roomId, rooms, publisherClient }) => {
        publisherClient.publish(roomId, JSON.stringify({
            type: "direct", targetUserId: data.targetUserId, data: {
                type: "webrtc_ice_candidate",
                candidate: data.candidate,
                senderId: userId
            }
        }));
    },

    chat_message: (data, { userId, roomId, rooms, publisherClient }) => {
        publisherClient.publish(roomId, JSON.stringify({
            type: "broadcast", excludeUserId: userId, data: {
                type: "chat_message",
                text: data.text,
                imageUrl: data.imageUrl,
                senderId: userId,
                senderName: data.senderName,
                timestamp: data.timestamp
            }
        }));
    },

    whiteboard_stroke: async (data, { userId, roomId, rooms, publisherClient }) => {
        if (data.stroke) {
            await publisherClient.rPush(`room:${roomId}:strokes`, JSON.stringify(data.stroke));
        }
        publisherClient.publish(roomId, JSON.stringify({
            type: "broadcast", excludeUserId: userId, data: {
                type: "whiteboard_stroke",
                stroke: data.stroke
            }
        }));
    },

    whiteboard_clear: async (data, { userId, roomId, rooms, publisherClient }) => {
        await publisherClient.del(`room:${roomId}:strokes`);
        publisherClient.publish(roomId, JSON.stringify({
            type: "broadcast", excludeUserId: userId, data: {
                type: "whiteboard_clear"
            }
        }));
    },

    request_whiteboard_history: async (data, { userId, roomId, publisherClient }) => {
        if (!userId) return;
        const rawStrokes = await publisherClient.lRange(`room:${roomId}:strokes`, 0, -1);
        const strokes = rawStrokes
            .map((raw: string) => {
                try { return JSON.parse(raw); } catch { return null; }
            })
            .filter(Boolean);

        publisherClient.publish(roomId, JSON.stringify({
            type: "direct",
            targetUserId: userId,
            data: { type: "whiteboard_history", strokes }
        }));
    },

    media_state: async (data, { userId, roomId, publisherClient }) => {
        if (!userId) return;
        const state = {
            micEnabled: Boolean(data.micEnabled),
            videoEnabled: Boolean(data.videoEnabled),
        };
        await publisherClient.hSet(`room:${roomId}:media`, userId, JSON.stringify(state));
        publisherClient.publish(roomId, JSON.stringify({
            type: "broadcast",
            excludeUserId: userId,
            data: {
                type: "media_state",
                userId,
                ...state,
            }
        }));
    },

    request_media_states: async (data, { userId, roomId, publisherClient }) => {
        if (!userId) return;
        const raw = await publisherClient.hGetAll(`room:${roomId}:media`);
        const states: Record<string, { micEnabled: boolean; videoEnabled: boolean }> = {};
        for (const [id, json] of Object.entries(raw)) {
            try {
                states[id] = JSON.parse(json as string);
            } catch {}
        }
        publisherClient.publish(roomId, JSON.stringify({
            type: "direct",
            targetUserId: userId,
            data: { type: "media_states", states }
        }));
    },

    kick_user: async (data, { userId, roomId, rooms, publisherClient }) => {
        const targetUserId = data.targetUserId;
        if (!userId || !targetUserId) return;

        const ownerId = await publisherClient.get(`room:${roomId}:owner`);
        if (!ownerId || userId !== ownerId) {
            console.warn(`Unauthorized kick attempt by ${userId} in room ${roomId}`);
            return;
        }
        if (targetUserId === ownerId) return;

        await publisherClient.publish(roomId, JSON.stringify({
            type: "direct",
            targetUserId,
            data: { type: "kicked", reason: "You were removed by the room owner." }
        }));

        await publisherClient.hDel(`room:${roomId}:users`, targetUserId);
        await publisherClient.hDel(`room:${roomId}:media`, targetUserId);

        const allUsersRaw = await publisherClient.hGetAll(`room:${roomId}:users`);
        const allUsers = Object.keys(allUsersRaw).map(id => ({ id, name: allUsersRaw[id] }));

        await publisherClient.publish(roomId, JSON.stringify({
            type: "broadcast",
            excludeUserId: null,
            data: { type: "users", users: allUsers, ownerId }
        }));

        const targetConnections = (rooms[roomId] || []).filter((u: any) => u.userId === targetUserId);
        if (targetConnections.length > 0) {
            setTimeout(() => {
                targetConnections.forEach((entry: any) => {
                    try { entry.ws.close(4001, "Kicked by owner"); } catch {}
                });
            }, 150);
        }
    },

    leave_room: async (data, { userId, roomId, publisherClient }) => {
        if (!userId) return;
        await publisherClient.hDel(`room:${roomId}:users`, userId);
        await publisherClient.hDel(`room:${roomId}:media`, userId);

        const allUsersRaw = await publisherClient.hGetAll(`room:${roomId}:users`);
        const allUsers = Object.keys(allUsersRaw).map(id => ({ id, name: allUsersRaw[id] }));
        let ownerId = await publisherClient.get(`room:${roomId}:owner`);

        if (ownerId === userId) {
            if (allUsers.length > 0) {
                ownerId = allUsers[0].id;
                await publisherClient.set(`room:${roomId}:owner`, ownerId);
            } else {
                ownerId = null;
                await publisherClient.del(`room:${roomId}:owner`);
            }
        }

        await publisherClient.publish(roomId, JSON.stringify({
            type: "broadcast",
            excludeUserId: null,
            data: { type: "users", users: allUsers, ownerId }
        }));
    },

    whiteboard_cursor: (data, { userId, roomId, rooms, publisherClient }) => {
        publisherClient.publish(roomId, JSON.stringify({
            type: "broadcast", excludeUserId: userId, data: {
                type: "whiteboard_cursor",
                x: data.x,
                y: data.y,
                username: data.username
            }
        }));
    },

    ask_ai: async (data, { userId, roomId, rooms, publisherClient }) => {
        if (!genAI) {
            publisherClient.publish(roomId, JSON.stringify({
                type: "broadcast", excludeUserId: "ai-assistant", data: {
                    type: "chat_ai_error",
                    messageId: data.messageId,
                    error: "System Error: GEMINI_API_KEY is not configured on the WebSocket server."
                }
            }));
            return;
        }

        try {
            const model = genAI.getGenerativeModel({ model: "gemini-3.5-flash-lite" });
            const selectedLanguage = data.language || 'javascript';
            const prompt = `You are a legendary, expert Senior Software Engineer and AI Pair Programmer.
Respond to the following request precisely, concisely, and with accurate markdown code snippets.
Also check whether the highlighted code actually matches the Selected Editor Language below. If there is a language mismatch (for example, C++ code while JavaScript is selected), point it out clearly first so the user knows to switch the language dropdown before running the code.

Selected Editor Language: ${selectedLanguage}
User Request: ${data.prompt}

Context (Highlighted Code snippet):
\`\`\`${selectedLanguage}
${data.code}
\`\`\`
`;
            let streamedAny = false;
            try {
                const result = await model.generateContentStream(prompt);
                // Prevent unhandled rejection from the tee'd response promise if the stream errors
                result.response.catch(() => {});

                for await (const chunk of result.stream) {
                    const chunkText = chunk.text();
                    if (!chunkText) continue;
                    streamedAny = true;
                    await publisherClient.publish(roomId, JSON.stringify({
                        type: "broadcast", excludeUserId: "ai-assistant", data: {
                            type: "chat_ai_chunk",
                            messageId: data.messageId,
                            text: chunkText,
                            senderId: "ai-assistant",
                            senderName: "Gemini AI",
                            timestamp: Date.now()
                        }
                    }));
                }
            } catch (streamError: any) {
                console.warn("AI stream error, checking fallback:", streamError?.message || streamError);
                if (streamedAny) {
                    throw streamError;
                }
                const fallbackResult = await model.generateContent(prompt);
                const fullText = fallbackResult.response.text();
                await publisherClient.publish(roomId, JSON.stringify({
                    type: "broadcast", excludeUserId: "ai-assistant", data: {
                        type: "chat_ai_chunk",
                        messageId: data.messageId,
                        text: fullText,
                        senderId: "ai-assistant",
                        senderName: "Gemini AI",
                        timestamp: Date.now()
                    }
                }));
            }
        } catch (error: any) {
            console.error("AI Error:", error);
            publisherClient.publish(roomId, JSON.stringify({
                type: "broadcast", excludeUserId: "ai-assistant", data: {
                    type: "chat_ai_error",
                    messageId: data.messageId,
                    error: "Failed to generate AI response: " + (error?.message || String(error))
                }
            })).catch((pubErr: any) => console.error("Failed to publish AI error:", pubErr));
        }
    },
};

export default requestRouter