import { useState, useEffect, useRef, useCallback } from 'react';

const ICE_SERVERS = {
    iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' },
    ],
};

export interface PeerMediaState {
    micEnabled: boolean;
    videoEnabled: boolean;
}

export const useWebRTC = (socket: WebSocket | null, userId: string, roomId: string, connectedUsers: any[]) => {
    const [localStream, setLocalStream] = useState<MediaStream | null>(null);
    const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
    const [remoteMediaStates, setRemoteMediaStates] = useState<Record<string, PeerMediaState>>({});
    
    const peerConnections = useRef<Record<string, RTCPeerConnection>>({});
    const makingOffer = useRef<Record<string, boolean>>({});
    const ignoreOffer = useRef<Record<string, boolean>>({});
    const isSettingRemoteAnswerPending = useRef<Record<string, boolean>>({});
    const pendingIceCandidates = useRef<Record<string, RTCIceCandidateInit[]>>({});

    const [micEnabled, setMicEnabled] = useState(false);
    const [videoEnabled, setVideoEnabled] = useState(false);

    const flushPendingIceCandidates = useCallback(async (peerId: string, pc: RTCPeerConnection) => {
        const queued = pendingIceCandidates.current[peerId];
        if (!queued || queued.length === 0) return;
        pendingIceCandidates.current[peerId] = [];
        for (const candidate of queued) {
            try {
                await pc.addIceCandidate(new RTCIceCandidate(candidate));
            } catch (err) {
                if (!ignoreOffer.current[peerId]) {
                    console.error("Queued ICE candidate error", err);
                }
            }
        }
    }, []);

    const createPeerConnection = useCallback((targetUserId: string) => {
        if (peerConnections.current[targetUserId]) return peerConnections.current[targetUserId];

        const pc = new RTCPeerConnection(ICE_SERVERS);
        peerConnections.current[targetUserId] = pc;
        makingOffer.current[targetUserId] = false;
        ignoreOffer.current[targetUserId] = false;
        isSettingRemoteAnswerPending.current[targetUserId] = false;
        pendingIceCandidates.current[targetUserId] = [];

        pc.onicecandidate = ({ candidate }) => {
            if (candidate && socket && socket.readyState === WebSocket.OPEN) {
                socket.send(JSON.stringify({
                    type: "webrtc_ice_candidate",
                    targetUserId,
                    candidate: candidate,
                    roomId
                }));
            }
        };

        pc.ontrack = (event) => {
            setRemoteStreams((prev) => {
                // Get the active stream or create a fresh one natively
                let currentStream = prev[targetUserId];
                if (!currentStream) {
                    currentStream = event.streams && event.streams[0] ? event.streams[0] : new MediaStream();
                }
                
                // Add the new arriving track and clean up old zombie tracks of the same kind
                if (!currentStream.getTracks().find(t => t.id === event.track.id)) {
                    const oldMatch = currentStream.getTracks().find(t => t.kind === event.track.kind);
                    if (oldMatch) {
                        currentStream.removeTrack(oldMatch);
                    }
                    currentStream.addTrack(event.track);
                }

                // Return a structurally NEW MediaStream array reference so React physically re-triggers the `<video srcObject>`!
                return {
                    ...prev,
                    [targetUserId]: new MediaStream(currentStream.getTracks())
                };
            });
        };

        pc.onnegotiationneeded = async () => {
             try {
                 makingOffer.current[targetUserId] = true;
                 const offer = await pc.createOffer();
                 if (pc.signalingState !== "stable") return;
                 await pc.setLocalDescription(offer);
                 if (socket && socket.readyState === WebSocket.OPEN) {
                     socket.send(JSON.stringify({
                         type: "webrtc_offer",
                         targetUserId,
                         offer: pc.localDescription,
                         roomId
                     }));
                 }
             } catch (e) {
                 console.error("Renegotiation failed", e);
             } finally {
                 makingOffer.current[targetUserId] = false;
             }
        };

        pc.oniceconnectionstatechange = () => {
             if (pc.iceConnectionState === 'disconnected' || pc.iceConnectionState === 'closed' || pc.iceConnectionState === 'failed') {
                 setRemoteStreams(prev => {
                     const newStreams = { ...prev };
                     delete newStreams[targetUserId];
                     return newStreams;
                 });
             }
        };

        if (localStream) {
            localStream.getTracks().forEach((track) => {
                try { pc.addTrack(track, localStream); } catch(e) {}
            });
        }

        return pc;
    }, [localStream, socket, roomId]);

    useEffect(() => {
        if (!socket) return;
        connectedUsers.forEach((user) => {
            if (user.id !== userId && !peerConnections.current[user.id]) {
                createPeerConnection(user.id);
            }
        });

        if (connectedUsers.length > 0) {
            const activeIds = new Set(connectedUsers.map((u) => u.id));
            Object.keys(peerConnections.current).forEach((peerId) => {
                if (!activeIds.has(peerId)) {
                    try { peerConnections.current[peerId].close(); } catch {}
                    delete peerConnections.current[peerId];
                    delete makingOffer.current[peerId];
                    delete ignoreOffer.current[peerId];
                    delete isSettingRemoteAnswerPending.current[peerId];
                    delete pendingIceCandidates.current[peerId];
                    setRemoteStreams((prev) => {
                        if (!(peerId in prev)) return prev;
                        const next = { ...prev };
                        delete next[peerId];
                        return next;
                    });
                    setRemoteMediaStates((prev) => {
                        if (!(peerId in prev)) return prev;
                        const next = { ...prev };
                        delete next[peerId];
                        return next;
                    });
                }
            });
        }
    }, [connectedUsers, socket, userId, createPeerConnection, roomId]);

    // Track sync purely based on MediaStream changes
    useEffect(() => {
        if (!localStream) return;
        Object.entries(peerConnections.current).forEach(([_, pc]) => {
            if (pc.signalingState === "closed") return;
            const senders = pc.getSenders();
            localStream.getTracks().forEach(track => {
                const existingSender = senders.find(s => s.track && s.track.kind === track.kind);
                if (existingSender) {
                    if (existingSender.track?.id !== track.id) {
                        try {
                            pc.removeTrack(existingSender);
                            pc.addTrack(track, localStream);
                        } catch(e) {
                            console.error("Remove/Add track fallback error", e);
                        }
                    }
                } else {
                    try { pc.addTrack(track, localStream); } catch(e) {}
                }
            });
        });
    }, [localStream]);

    useEffect(() => {
        let isCancelled = false;

        if (!navigator.mediaDevices?.getUserMedia) {
            console.warn("MediaDevices API unavailable (requires HTTPS or localhost).");
            return;
        }

        const acquireMedia = async () => {
            const attempts: MediaStreamConstraints[] = [
                { video: true, audio: true },
                { audio: true },
                { video: true },
            ];
            for (const constraints of attempts) {
                try {
                    const stream = await navigator.mediaDevices.getUserMedia(constraints);
                    if (isCancelled) {
                        stream.getTracks().forEach((track) => track.stop());
                        return;
                    }
                    setLocalStream(stream);
                    setMicEnabled(stream.getAudioTracks().some((t) => t.readyState === "live"));
                    setVideoEnabled(stream.getVideoTracks().some((t) => t.readyState === "live"));
                    return;
                } catch (err) {
                    console.warn("getUserMedia failed for", constraints, err);
                }
            }
            if (!isCancelled) {
                setMicEnabled(false);
                setVideoEnabled(false);
            }
        };

        acquireMedia();

        return () => {
            isCancelled = true;
        };
    }, []);

    // Perfect negotiation incoming handler
    useEffect(() => {
        if (!socket) return;

        const handleMessage = async (event: MessageEvent) => {
            try {
                const data = JSON.parse(event.data);
                if (!data.type?.startsWith("webrtc_")) return;

                if (!data.senderId) return;

                let pc = peerConnections.current[data.senderId];
                if (!pc) {
                    pc = createPeerConnection(data.senderId);
                }

                if (data.type === "webrtc_offer") {
                    const polite = userId > data.senderId;
                    const offerCollision = data.offer.type === "offer" && 
                        (makingOffer.current[data.senderId] || pc.signalingState !== "stable");

                    ignoreOffer.current[data.senderId] = !polite && offerCollision;
                    if (ignoreOffer.current[data.senderId]) {
                        return;
                    }

                    if (pc.signalingState !== "stable") {
                        await Promise.all([
                            pc.setLocalDescription({ type: "rollback" }),
                            pc.setRemoteDescription(new RTCSessionDescription(data.offer))
                        ]);
                    } else {
                        await pc.setRemoteDescription(new RTCSessionDescription(data.offer));
                    }
                    await flushPendingIceCandidates(data.senderId, pc);

                    const answer = await pc.createAnswer();
                    await pc.setLocalDescription(answer);
                    if (socket.readyState === WebSocket.OPEN) {
                        socket.send(JSON.stringify({
                            type: "webrtc_answer",
                            targetUserId: data.senderId,
                            answer: pc.localDescription,
                            roomId
                        }));
                    }
                }

                if (data.type === "webrtc_answer") {
                    if (pc.signalingState === "have-local-offer") {
                        isSettingRemoteAnswerPending.current[data.senderId] = true;
                        await pc.setRemoteDescription(new RTCSessionDescription(data.answer));
                        isSettingRemoteAnswerPending.current[data.senderId] = false;
                        await flushPendingIceCandidates(data.senderId, pc);
                    }
                }

                if (data.type === "webrtc_ice_candidate") {
                    try {
                        if (data.candidate && data.candidate.candidate) {
                            if (pc.remoteDescription && pc.remoteDescription.type) {
                                await pc.addIceCandidate(new RTCIceCandidate(data.candidate));
                            } else {
                                if (!pendingIceCandidates.current[data.senderId]) {
                                    pendingIceCandidates.current[data.senderId] = [];
                                }
                                pendingIceCandidates.current[data.senderId].push(data.candidate);
                            }
                        }
                    } catch(err) {
                        if (!ignoreOffer.current[data.senderId]) {
                            console.error("Ice candidate error", err);
                        }
                    }
                }

            } catch (err) {
                console.error("Error handling webrtc message", err);
            }
        };

        socket.addEventListener("message", handleMessage);

        return () => {
            socket.removeEventListener("message", handleMessage);
        };
    }, [socket, createPeerConnection, flushPendingIceCandidates, roomId, userId]);

    // Broadcast local mic/camera state so remote peers immediately hide frozen last video frames
    useEffect(() => {
        if (!socket || !userId || !roomId) return;

        const sendState = () => {
            if (socket.readyState === WebSocket.OPEN) {
                socket.send(JSON.stringify({
                    type: "media_state",
                    roomId,
                    micEnabled,
                    videoEnabled,
                }));
            }
        };

        if (socket.readyState === WebSocket.OPEN) {
            sendState();
        } else {
            socket.addEventListener("open", sendState);
            return () => socket.removeEventListener("open", sendState);
        }
    }, [socket, userId, roomId, micEnabled, videoEnabled]);

    // Receive remote mic/camera states and request initial snapshot on connect
    useEffect(() => {
        if (!socket) return;

        const requestStates = () => {
            if (socket.readyState === WebSocket.OPEN) {
                socket.send(JSON.stringify({ type: "request_media_states", roomId }));
            }
        };

        const handleMediaMessage = (event: MessageEvent) => {
            try {
                const data = JSON.parse(event.data);
                if (data.type === "media_state" && data.userId) {
                    setRemoteMediaStates((prev) => ({
                        ...prev,
                        [data.userId]: {
                            micEnabled: Boolean(data.micEnabled),
                            videoEnabled: Boolean(data.videoEnabled),
                        },
                    }));
                } else if (data.type === "media_states" && data.states) {
                    setRemoteMediaStates(data.states);
                }
            } catch {}
        };

        socket.addEventListener("message", handleMediaMessage);
        if (socket.readyState === WebSocket.OPEN) {
            requestStates();
        } else {
            socket.addEventListener("open", requestStates);
        }

        return () => {
            socket.removeEventListener("message", handleMediaMessage);
            socket.removeEventListener("open", requestStates);
        };
    }, [socket, roomId]);

    const toggleMic = async () => {
        if (micEnabled && localStream) {
            localStream.getAudioTracks().forEach(track => {
                track.stop();
            });
            setMicEnabled(false);
        } else {
            if (!navigator.mediaDevices?.getUserMedia) return;
            try {
                const newStream = await navigator.mediaDevices.getUserMedia({ audio: true });
                const newTrack = newStream.getAudioTracks()[0];

                const baseStream = localStream ? new MediaStream(localStream.getTracks()) : new MediaStream();
                baseStream.getAudioTracks().forEach((t) => baseStream.removeTrack(t));
                baseStream.addTrack(newTrack);

                setLocalStream(baseStream);
                setMicEnabled(true);
            } catch(e) { console.error(e); }
        }
    };

    const toggleVideo = async () => {
        if (videoEnabled && localStream) {
            localStream.getVideoTracks().forEach(track => {
                track.stop();
            });
            setVideoEnabled(false);
        } else {
            if (!navigator.mediaDevices?.getUserMedia) return;
            try {
                const newStream = await navigator.mediaDevices.getUserMedia({ video: true });
                const newTrack = newStream.getVideoTracks()[0];

                const baseStream = localStream ? new MediaStream(localStream.getTracks()) : new MediaStream();
                baseStream.getVideoTracks().forEach((t) => baseStream.removeTrack(t));
                baseStream.addTrack(newTrack);

                setLocalStream(baseStream);
                setVideoEnabled(true);
            } catch(e) { console.error(e); }
        }
    };

    return { 
        localStream, remoteStreams, remoteMediaStates,
        toggleMic, toggleVideo, 
        micEnabled, videoEnabled
    };
};
