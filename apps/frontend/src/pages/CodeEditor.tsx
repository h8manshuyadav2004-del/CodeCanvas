import { useState, useEffect, useRef } from "react";
import * as Y from 'yjs';
import { WebsocketProvider } from 'y-websocket';
import { MonacoBinding } from 'y-monaco';
import MonacoEditor from "@monaco-editor/react";
import { registerMonacoSnippets } from "../utils/monacoSnippets";
import { userAtom } from "../atoms/userAtom";
import { useRecoilState } from "recoil";
import { socketAtom } from "../atoms/socketAtom";
import { useNavigate, useParams } from "react-router-dom";
import { connectedUsersAtom } from "../atoms/connectedUsersAtom";
import { CodeEditorHeader } from "@/components/CodeEditorHeader";
import { UserList } from "@/components/UsersList";
import { ChatWindow } from "@/components/ChatWindow";
import type { ChatMessage } from "@/components/ChatWindow";
import Whiteboard from "@/components/Whiteboard";
import { CodeOutput } from "@/components/CodeOutput";
import { VideoStrip } from "@/components/VideoStrip";
import { useWebRTC } from "@/hooks/useWebRTC";
import { toast } from "sonner";
import { v4 as uuidv4 } from "uuid";
import { X } from "lucide-react";
import { copyToClipboard } from "@/lib/clipboard";
import { clearSession, loadSession } from "@/lib/session";

// CodeEditor Component
export const CodeEditor = () => {
    const [code, setCode] = useState<any>("// Write your code here...");
    const editorRef = useRef<any>(null);
    const [language, setLanguage] = useState("javascript");
    const [output, setOutput] = useState<string[]>([]); // Output logs
    const [socket, setSocket] = useRecoilState<WebSocket | null>(socketAtom);
    const [isLoading, setIsLoading] = useState(false); // Loading state
    const [currentButtonState, setCurrentButtonState] = useState("Submit Code");
    const [input, setInput] = useState<string>(""); // Input for code
    const [user, setUser] = useRecoilState(userAtom);
    const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
    const [activeTab, setActiveTab] = useState<'users' | 'chat' | 'io'>('users');
    const [activeView, setActiveView] = useState<'editor' | 'whiteboard'>('editor');
    const [isChatZoomed, setIsChatZoomed] = useState(false);
    const [hasUnreadChat, setHasUnreadChat] = useState(false);
    const [hasUnreadOutput, setHasUnreadOutput] = useState(false);
    const activeTabRef = useRef<'users' | 'chat' | 'io'>('users');
    activeTabRef.current = activeTab;
    const runTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const navigate = useNavigate();

    const clearRunTimeout = () => {
        if (runTimeoutRef.current) {
            clearTimeout(runTimeoutRef.current);
            runTimeoutRef.current = null;
        }
    };

    useEffect(() => {
        return () => clearRunTimeout();
    }, []);

    const handleEditorWillMount = (monaco: any) => {
        registerMonacoSnippets(monaco);
    };

    // multipleyer state
    const [connectedUsers, setConnectedUsers] = useRecoilState<any[]>(connectedUsersAtom);
    const [ownerId, setOwnerId] = useState<string | null>(null);
    const params = useParams();
    const isExitingRef = useRef(false);

    const { localStream, remoteStreams, remoteMediaStates, toggleMic, toggleVideo, micEnabled, videoEnabled } = useWebRTC(socket, user.id, user.roomId, connectedUsers);

    // Reconnect WebSocket automatically after a page refresh when a session exists in sessionStorage
    useEffect(() => {
        if (socket || isExitingRef.current) return;

        const session = user.id && user.roomId && user.name ? user : loadSession(params.roomId);
        if (!session) {
            navigate('/' + (params.roomId || 'join'), { replace: true });
            return;
        }

        if (!user.id || !user.roomId) {
            setUser(session);
        }

        const ws = new WebSocket(
            `${import.meta.env.VITE_WS_URL}?roomId=${encodeURIComponent(session.roomId)}&id=${encodeURIComponent(session.id)}&name=${encodeURIComponent(session.name)}`
        );
        setSocket(ws);
    }, [socket, user, params.roomId, navigate, setSocket, setUser]);

    useEffect(() => {
        if (!socket) return;

        const requestInitialState = () => {
            if (socket.readyState !== WebSocket.OPEN) return;
            socket.send(
                JSON.stringify({
                    type: "requestToGetUsers",
                    roomId: user.roomId
                })
            );
            socket.send(
                JSON.stringify({
                    type: "requestForAllData",
                })
            );
        };

        if (socket.readyState === WebSocket.OPEN) {
            requestInitialState();
        } else {
            socket.addEventListener("open", requestInitialState);
        }

        socket.onclose = () => {
            console.log('Socket closed');
            setSocket(null);
            if (isExitingRef.current) {
                setUser({ id: "", name: "", roomId: "" });
                setConnectedUsers([]);
            }
        };

        return () => {
            socket.removeEventListener("open", requestInitialState);
            socket.onclose = null;
            socket.close();
        };
    }, [socket, user.id, user.roomId]);

    useEffect(() => {
        if (!socket) return;
        const handleMessage = (event: MessageEvent) => {
                const data = JSON.parse(event.data);

                if (data.type === 'users') {
                    toast.success("Users updated in room")
                    setConnectedUsers(data.users);
                    if (data.ownerId !== undefined) {
                        setOwnerId(data.ownerId);
                    }
                }

                if (data.type === 'kicked') {
                    isExitingRef.current = true;
                    clearSession();
                    toast.error(data.reason || "You were removed by the room owner.");
                    if (socket) {
                        socket.onclose = null;
                        socket.close();
                    }
                    setSocket(null);
                    setConnectedUsers([]);
                    setOwnerId(null);
                    setUser({ id: "", name: "", roomId: "" });
                    navigate("/", { replace: true });
                    return;
                }

                if (data.type === "code") {
                    // Do nothing, YJS handles code synchronization natively now
                }

                if (data.type === "output") {
                    clearRunTimeout();
                    setOutput((prevOutput) => [...prevOutput, data.message]);
                    if (activeTabRef.current !== "io") {
                        setHasUnreadOutput(true);
                    }
                    toast.success("Code compiled successfully", {
                        description: "You can see the code output in output section",
                    })
                    handleButtonStatus("Submit Code", false);
                }
                if (data.type === "input") {
                    setInput(data.input);
                }

                if (data.type === "language") {
                    toast.success(`Language changed to ${data.language}`)
                    setLanguage(data.language);
                }

                if (data.type === "submitBtnStatus") {
                    setCurrentButtonState(data.value);
                    setIsLoading(data.isLoading);
                }

                if(data.type === "requestForAllData") {
                    socket.send(
                        JSON.stringify({
                            type: "allData",
                            code: code,
                            language: language,
                            input: input,
                            output: output,
                            currentButtonState,
                            isLoading,
                            userId: data.userId
                        })
                    )
                }

                if(data.type === "allData") {
                    setLanguage(data.language);
                    setCode(data.code);
                    setInput(data.input);
                    setCurrentButtonState(data.currentButtonState);
                    setIsLoading(data.isLoading);
                }

                if (data.type === "chat_ai_chunk") {
                    if (activeTabRef.current !== "chat") {
                        setHasUnreadChat(true);
                    }
                    setChatMessages((prev) => {
                        const existingMsgIndex = prev.findIndex(m => m.id === data.messageId);
                        if (existingMsgIndex >= 0) {
                            const newMessages = [...prev];
                            newMessages[existingMsgIndex] = {
                                ...newMessages[existingMsgIndex],
                                text: newMessages[existingMsgIndex].text + data.text
                            };
                            return newMessages;
                        } else {
                            return [...prev, {
                                id: data.messageId,
                                text: data.text,
                                senderId: data.senderId,
                                senderName: data.senderName,
                                timestamp: data.timestamp,
                                isAi: true
                            }];
                        }
                    });
                }

                if (data.type === "chat_ai_error") {
                     setChatMessages((prev) => [
                        ...prev, {
                            id: uuidv4(),
                            text: `**Error**: ${data.error}`,
                            senderId: "ai-assistant",
                            senderName: "Gemini AI",
                            timestamp: Date.now(),
                            isAi: true
                        }
                     ]);
                }

                if (data.type === "chat_message") {
                    if (activeTabRef.current !== "chat") {
                        setHasUnreadChat(true);
                    }
                    setChatMessages((prev) => [
                        ...prev,
                        {
                            id: uuidv4(),
                            text: data.text,
                            imageUrl: data.imageUrl,
                            senderId: data.senderId,
                            senderName: data.senderName,
                            timestamp: data.timestamp
                        }
                    ]);
                }
            };

        socket.addEventListener('message', handleMessage);
        return () => {
            socket.removeEventListener('message', handleMessage);
        };
    }, [socket, code, input, language, currentButtonState, isLoading, connectedUsers, navigate, params.roomId]);

    const handleSubmit = async () => {
        clearRunTimeout();
        handleButtonStatus("Submitting...", true);

        const submission = {
            code: editorRef.current ? editorRef.current.getValue() : code,
            language,
            roomId: user.roomId,
            input
        };

        // 30s client-side safety reset so a dropped WS message can never leave the Run button stuck
        runTimeoutRef.current = setTimeout(() => {
            runTimeoutRef.current = null;
            setOutput((prevOutput) => [
                ...prevOutput,
                "Timed out waiting for execution output. Please try again.",
            ]);
            if (activeTabRef.current !== "io") {
                setHasUnreadOutput(true);
            }
            handleButtonStatus("Submit Code", false);
        }, 30_000);

        try {
            const res = await fetch(`${import.meta.env.VITE_PRIMARY_BACKEND_URL}/submit`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify(submission),
            });

            if (!res.ok) {
                clearRunTimeout();
                setOutput((prevOutput) => [
                    ...prevOutput,
                    "Error submitting code. Please try again.",
                ]);
                handleButtonStatus("Submit Code", false);
                return;
            }

            handleButtonStatus("Compiling...", true);
        } catch {
            clearRunTimeout();
            setOutput((prevOutput) => [
                ...prevOutput,
                "Network error submitting code. Please try again.",
            ]);
            handleButtonStatus("Submit Code", false);
        }
    }

    const handleInputChange = (e: any) => {
        setInput(e.target.value);
        socket?.send(
            JSON.stringify({
                type: "input",
                input: e.target.value,
                roomId: user.roomId
            })
        )
    }

    const handleLanguageChange = (value: any) => {
        setLanguage(value);
        socket?.send(
            JSON.stringify({
                type: "language",
                language: value,
                roomId: user.roomId
            })
        )
    }

    const handleButtonStatus = (value: any, isLoading: any) => {
        setCurrentButtonState(value);
        setIsLoading(isLoading);
        socket?.send(
            JSON.stringify({
                type: "submitBtnStatus",
                value: value,
                isLoading: isLoading,
                roomId: user.roomId
            })
        )
    }

    const handleSendChatMessage = (text: string, imageUrl?: string) => {
        const newMessage: ChatMessage = {
            id: uuidv4(),
            text,
            imageUrl,
            senderId: user.id || "",
            senderName: user.name || "Local User",
            timestamp: Date.now()
        };

        // Instantly add it to our own view
        setChatMessages(prev => [...prev, newMessage]);

        // Send over socket to broadcast to others
        socket?.send(JSON.stringify({
            type: "chat_message",
            roomId: user.roomId,
            text: newMessage.text,
            imageUrl: newMessage.imageUrl,
            senderName: newMessage.senderName,
            timestamp: newMessage.timestamp
        }));
    };

    const handleShare = async () => {
        const roomId = user.roomId || params.roomId || "";
        const ok = await copyToClipboard(`${window.location.origin}/${roomId}`);
        if (ok) {
            toast.success("Invite link copied");
        } else {
            toast.error("Unable to copy invite link");
        }
    };

    const handleCopyRoomId = async () => {
        const roomId = user.roomId || params.roomId || "";
        const ok = await copyToClipboard(roomId);
        if (ok) {
            toast.success("Room ID copied");
        } else {
            toast.error("Unable to copy room ID");
        }
    };

    const handleExitRoom = () => {
        isExitingRef.current = true;
        clearSession();
        if (socket) {
            if (socket.readyState === WebSocket.OPEN) {
                socket.send(JSON.stringify({ type: "leave_room", roomId: user.roomId }));
            }
            socket.onclose = null;
            socket.close();
        }
        setSocket(null);
        setConnectedUsers([]);
        setOwnerId(null);
        setUser({ id: "", name: "", roomId: "" });
        navigate("/", { replace: true });
    };

    const handleKickUser = (targetUserId: string, targetName: string) => {
        if (!socket || socket.readyState !== WebSocket.OPEN) return;
        socket.send(JSON.stringify({
            type: "kick_user",
            roomId: user.roomId,
            targetUserId,
        }));
        toast.info(`Removing ${targetName} from room...`);
    };

    const handleAIAction = (ed: any, prompt: string) => {
        const selection = ed.getSelection();
        const selectedText = ed.getModel().getValueInRange(selection);
        
        if (!selectedText || selectedText.trim() === "") {
            toast.error("Please highlight some code first to use AI");
            return;
        }

        const messageId = uuidv4();
        
        // Broadcast the initial intent message
        const intentMsg = {
            id: uuidv4(),
            text: `*Asking AI:* ${prompt}`,
            senderId: user.id || "",
            senderName: user.name || "User",
            timestamp: Date.now()
        };
        setChatMessages(prev => [...prev, intentMsg]);
        socket?.send(JSON.stringify({ ...intentMsg, type: "chat_message", roomId: user.roomId }));

        // Send the AI command directly to the websocket backend
        socket?.send(JSON.stringify({
            type: "ask_ai",
            messageId,
            roomId: user.roomId,
            prompt,
            code: selectedText,
            language
        }));
        
        // Open the chat tab automatically
        setActiveTab("chat");
        toast.info("Gemini AI is analyzing your code...");
    };

    const handleAIActionRef = useRef(handleAIAction);
    handleAIActionRef.current = handleAIAction;

    const handleEditorDidMount = (editor: any) => {
        editorRef.current = editor;

        const doc = new Y.Doc();
        // Connect to the Yjs WebSocket endpoint (/yjs on the realtime WebSocket server)
        const wsBaseUrl = import.meta.env.VITE_WS_URL?.replace(/\/+$/, "");
        const defaultYjsUrl = wsBaseUrl
            ? `${wsBaseUrl}/yjs`
            : `${window.location.protocol === "https:" ? "wss:" : "ws:"}//${window.location.hostname}:5000/yjs`;
        const provider = new WebsocketProvider(import.meta.env.VITE_YJS_WEBSOCKET_URL || defaultYjsUrl, user.roomId, doc);
        const type = doc.getText('monaco');

        let debounceTimer: ReturnType<typeof setTimeout>;
        type.observe(() => {
            clearTimeout(debounceTimer);
            // 1.5s Debounce for saving data
            debounceTimer = setTimeout(() => {
                localStorage.setItem(`synccode_${user.roomId}`, type.toString());
                // Silently auto-save without showing a toast every time
            }, 1500);
        });

        new MonacoBinding(type, editorRef.current.getModel(), new Set([editorRef.current]), provider.awareness);

        provider.awareness.setLocalStateField('user', {
             name: user.name || 'Anonymous',
             color: '#' + Math.floor(Math.random()*16777215).toString(16)
        });

        // AI Pair Programmer Monaco Actions
        editor.addAction({
            id: "ai-explain-code",
            label: "🧠 AI: Explain this logic",
            contextMenuGroupId: "navigation",
            contextMenuOrder: 1,
            run: (ed: any) => handleAIActionRef.current(ed, "Explain this logic step-by-step.")
        });
        editor.addAction({
            id: "ai-find-bugs",
            label: "🐛 AI: Find Bugs",
            contextMenuGroupId: "navigation",
            contextMenuOrder: 2,
            run: (ed: any) => handleAIActionRef.current(ed, "Find bugs or security vulnerabilities in this code.")
        });
        editor.addAction({
            id: "ai-optimize-code",
            label: "⚡ AI: Optimize Code",
            contextMenuGroupId: "navigation",
            contextMenuOrder: 3,
            run: (ed: any) => handleAIActionRef.current(ed, "Optimize this code for performance and readability.")
        });
    }

    return (
        <div className="h-screen overflow-hidden bg-background text-foreground">
            <div className="mx-auto flex h-full max-w-[1600px] flex-col px-3 pb-2.5 lg:px-4">
                <CodeEditorHeader
                    language={language}
                    onLanguageChange={handleLanguageChange}
                    onSubmit={handleSubmit}
                    isLoading={isLoading}
                    currentButtonState={currentButtonState}
                    activeView={activeView}
                    onViewChange={setActiveView}
                    participantCount={connectedUsers.length}
                    onShare={handleShare}
                    onCopyRoomId={handleCopyRoomId}
                    onExitRoom={handleExitRoom}
                />

                <div className="flex min-h-0 flex-1 flex-col gap-3 xl:flex-row">
                    {/* Code Editor / Whiteboard */}
                    <div className="order-2 min-h-0 flex-1 xl:order-1">
                        <div className="h-full overflow-hidden rounded-lg border border-border bg-[#1e1e1e]">
                            <div className={activeView === 'editor' ? 'flex h-full flex-grow' : 'hidden'}>
                                <MonacoEditor
                                    options={{
                                        smoothScrolling: true,
                                        fastScrollSensitivity: 1,
                                        scrollBeyondLastLine: false,
                                        minimap: { enabled: false },
                                        suggestOnTriggerCharacters: true,
                                        quickSuggestions: true,
                                        wordBasedSuggestions: "currentDocument"
                                    }}
                                    beforeMount={handleEditorWillMount}
                                    onMount={handleEditorDidMount}
                                    language={language}
                                    theme="vs-dark"
                                    height="100%"
                                />
                            </div>
                            {/* Keep Whiteboard mounted even while viewing Editor so remote strokes are never missed */}
                            <div className={activeView === 'whiteboard' ? 'h-full' : 'hidden'}>
                                <Whiteboard roomId={user.roomId} username={user.name || "User"} socket={socket} />
                            </div>
                        </div>
                    </div>

                    {/* Compact Right Sidebar: Users, Chat, I/O */}
                    <aside className="order-1 flex max-h-[45vh] min-h-0 w-full shrink-0 flex-col rounded-lg border border-border bg-card xl:order-2 xl:max-h-none xl:w-[290px]">
                        {/* Compact Tabs Navigation */}
                        <div className="flex shrink-0 gap-1 border-b border-border p-1.5">
                            <button
                                onClick={() => setActiveTab('users')}
                                className={`flex-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors ${activeTab === 'users' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}
                            >
                                People
                            </button>
                            <button
                                onClick={() => {
                                    setActiveTab('chat');
                                    setHasUnreadChat(false);
                                }}
                                className={`relative flex-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors ${activeTab === 'chat' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}
                            >
                                <span className="inline-flex items-center gap-1.5">
                                    Chat
                                    {hasUnreadChat && activeTab !== 'chat' && (
                                        <span className="size-1.5 rounded-full bg-blue-400" aria-label="Unread chat messages" />
                                    )}
                                </span>
                            </button>
                            <button
                                onClick={() => {
                                    setActiveTab('io');
                                    setHasUnreadOutput(false);
                                }}
                                className={`relative flex-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors ${activeTab === 'io' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}
                            >
                                <span className="inline-flex items-center gap-1.5">
                                    Output
                                    {hasUnreadOutput && activeTab !== 'io' && (
                                        <span className="size-1.5 rounded-full bg-emerald-400" aria-label="New execution output" />
                                    )}
                                </span>
                            </button>
                        </div>

                        {/* Tab Contents - Using hidden class to maintain state across switches */}
                        <div className={`min-h-0 flex-1 overflow-hidden ${activeTab === 'users' ? 'flex flex-col' : 'hidden'}`}>
                            <UserList
                                users={connectedUsers}
                                roomId={user.roomId}
                                localUserId={user.id}
                                localUserName={user.name}
                                ownerId={ownerId}
                                onKickUser={handleKickUser}
                            />
                        </div>

                        <div
                            className={`min-h-0 flex-1 ${activeTab === 'chat' ? 'flex flex-col' : 'hidden'} group relative`}
                            onDoubleClick={() => setIsChatZoomed(true)}
                        >
                            <div className="h-full">
                                <div className="pointer-events-none absolute right-2 top-2 z-10 rounded bg-black/60 px-1.5 py-0.5 text-[10px] text-white opacity-0 transition-opacity group-hover:opacity-100">
                                    Double-click to zoom
                                </div>
                                <ChatWindow
                                    messages={chatMessages}
                                    localUserId={user.id || ""}
                                    onSendMessage={handleSendChatMessage}
                                />
                            </div>
                        </div>

                        <div className={`min-h-0 flex-1 ${activeTab === 'io' ? 'block' : 'hidden'}`}>
                            <CodeOutput
                                output={output}
                                onClear={() => setOutput([])}
                                input={input}
                                onInputChange={handleInputChange}
                            />
                        </div>
                    </aside>
                </div>

                {/* Slim Collapsible Video Call Strip */}
                <VideoStrip
                    users={connectedUsers}
                    localUserId={user.id}
                    localUserName={user.name}
                    localStream={localStream}
                    remoteStreams={remoteStreams}
                    remoteMediaStates={remoteMediaStates}
                    micEnabled={micEnabled}
                    videoEnabled={videoEnabled}
                    toggleMic={toggleMic}
                    toggleVideo={toggleVideo}
                />
            </div>

            {/* Zoomed Chat Modal */}
            {isChatZoomed && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
                    <div className="relative w-full max-w-5xl h-[85vh]">
                        <button 
                            onClick={() => setIsChatZoomed(false)}
                            className="absolute top-4 right-4 z-10 p-2 bg-black/50 hover:bg-black/80 text-white rounded-full transition-colors"
                        >
                            <X size={24} />
                        </button>
                        <ChatWindow 
                            messages={chatMessages} 
                            localUserId={user.id || ""} 
                            onSendMessage={handleSendChatMessage} 
                        />
                    </div>
                </div>
            )}
        </div>
    );
}
