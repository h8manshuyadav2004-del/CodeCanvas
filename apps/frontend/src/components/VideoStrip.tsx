import { useEffect, useRef, useState } from "react";
import {
  Camera,
  CameraOff,
  ChevronDown,
  ChevronUp,
  Maximize2,
  Mic,
  MicOff,
  Video,
  X,
} from "lucide-react";
import { ParticipantAvatar } from "@/components/ui/participant-avatar";

interface User {
  id: string;
  name: string;
}

interface VideoStripProps {
  users: User[];
  localUserId?: string;
  localUserName?: string;
  localStream?: MediaStream | null;
  remoteStreams?: Record<string, MediaStream>;
  remoteMediaStates?: Record<string, { micEnabled: boolean; videoEnabled: boolean }>;
  micEnabled?: boolean;
  videoEnabled?: boolean;
  toggleMic?: () => void;
  toggleVideo?: () => void;
}

function hasLiveVideo(stream: MediaStream | null): boolean {
  return Boolean(stream && stream.getVideoTracks().some((t) => t.readyState === "live" && t.enabled));
}

const RemoteAudio = ({ stream }: { stream: MediaStream }) => {
  const audioRef = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    if (!audioRef.current) return;
    audioRef.current.srcObject = stream;
    audioRef.current.play().catch(() => {});
  }, [stream]);
  return <audio ref={audioRef} autoPlay playsInline className="hidden" />;
};

const VideoTile = ({
  name,
  stream,
  isLocal,
  onExpand,
  showVideo,
  micMuted,
}: {
  name: string;
  stream: MediaStream | null;
  isLocal?: boolean;
  onExpand?: () => void;
  showVideo: boolean;
  micMuted?: boolean;
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (videoRef.current) videoRef.current.srcObject = showVideo ? stream : null;
  }, [stream, showVideo]);

  return (
    <button
      type="button"
      onClick={onExpand}
      className="group relative h-[78px] aspect-video shrink-0 overflow-hidden rounded-md border border-border bg-[#141416] text-left transition-colors hover:border-white/25"
    >
      {/* Keep video muted because RemoteAudio plays remote peer audio continuously without echo */}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className={`size-full object-cover ${isLocal ? "-scale-x-100" : ""} ${showVideo ? "block" : "hidden"}`}
      />
      {!showVideo && (
        <span className="flex size-full items-center justify-center">
          <ParticipantAvatar name={name} className="size-8 text-xs" />
        </span>
      )}
      <span className="absolute bottom-1 left-1.5 flex max-w-[85%] items-center gap-1 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-medium leading-none text-zinc-100">
        {micMuted && <MicOff className="size-2.5 shrink-0 text-red-400" />}
        <span className="truncate">{isLocal ? "You" : name}</span>
      </span>
      <span className="absolute right-1 top-1 rounded bg-black/65 p-1 text-white opacity-0 transition-opacity group-hover:opacity-100">
        <Maximize2 className="size-2.5" />
      </span>
    </button>
  );
};

export const VideoStrip = ({
  users,
  localUserId,
  localUserName,
  localStream,
  remoteStreams,
  remoteMediaStates,
  micEnabled,
  videoEnabled,
  toggleMic,
  toggleVideo,
}: VideoStripProps) => {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [zoomed, setZoomed] = useState<{ stream: MediaStream | null; label: string; isLocal: boolean; showVideo: boolean } | null>(null);
  const zoomedVideoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (zoomedVideoRef.current) {
      zoomedVideoRef.current.srcObject = zoomed?.showVideo ? zoomed.stream : null;
    }
  }, [zoomed]);

  const remoteUsers = users.filter((u) => u.id !== localUserId);
  const totalCount = (localUserName ? 1 : 0) + remoteUsers.length;
  const localShowVideo = Boolean(videoEnabled && hasLiveVideo(localStream || null));

  return (
    <section
      aria-label="Video call"
      className="mt-2.5 shrink-0 rounded-lg border border-border bg-card"
    >
      {remoteStreams &&
        Object.entries(remoteStreams).map(([peerId, stream]) => (
          <RemoteAudio key={peerId} stream={stream} />
        ))}

      {isCollapsed ? (
        <div className="flex h-9 items-center justify-between px-3">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Video className="size-3.5" />
            <span>
              Call · {totalCount} {totalCount === 1 ? "participant" : "participants"}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={toggleMic}
              aria-label={micEnabled ? "Mute microphone" : "Turn on microphone"}
              className={`inline-flex size-6 items-center justify-center rounded transition-colors ${
                micEnabled
                  ? "bg-muted text-foreground hover:bg-muted/80"
                  : "bg-red-500/15 text-red-400 hover:bg-red-500/25"
              }`}
            >
              {micEnabled ? <Mic className="size-3.5" /> : <MicOff className="size-3.5" />}
            </button>
            <button
              type="button"
              onClick={toggleVideo}
              aria-label={videoEnabled ? "Turn off camera" : "Turn on camera"}
              className={`inline-flex size-6 items-center justify-center rounded transition-colors ${
                videoEnabled
                  ? "bg-muted text-foreground hover:bg-muted/80"
                  : "bg-red-500/15 text-red-400 hover:bg-red-500/25"
              }`}
            >
              {videoEnabled ? <Camera className="size-3.5" /> : <CameraOff className="size-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => setIsCollapsed(false)}
              className="ml-1 inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <ChevronUp className="size-3.5" />
              Show
            </button>
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-2.5 px-2.5 py-2">
          <div className="flex shrink-0 flex-col gap-1.5 border-r border-border pr-2.5">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={toggleMic}
                title={micEnabled ? "Mute microphone" : "Turn on microphone"}
                aria-label={micEnabled ? "Mute microphone" : "Turn on microphone"}
                className={`inline-flex size-7 items-center justify-center rounded-md transition-colors ${
                  micEnabled
                    ? "bg-muted text-foreground hover:bg-muted/80"
                    : "bg-red-500/15 text-red-400 hover:bg-red-500/25"
                }`}
              >
                {micEnabled ? <Mic className="size-3.5" /> : <MicOff className="size-3.5" />}
              </button>
              <button
                type="button"
                onClick={toggleVideo}
                title={videoEnabled ? "Turn off camera" : "Turn on camera"}
                aria-label={videoEnabled ? "Turn off camera" : "Turn on camera"}
                className={`inline-flex size-7 items-center justify-center rounded-md transition-colors ${
                  videoEnabled
                    ? "bg-muted text-foreground hover:bg-muted/80"
                    : "bg-red-500/15 text-red-400 hover:bg-red-500/25"
                }`}
              >
                {videoEnabled ? <Camera className="size-3.5" /> : <CameraOff className="size-3.5" />}
              </button>
            </div>
            <button
              type="button"
              onClick={() => setIsCollapsed(true)}
              className="inline-flex items-center justify-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <ChevronDown className="size-3" />
              Hide
            </button>
          </div>

          <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto">
            {localUserName && (
              <VideoTile
                name={localUserName}
                stream={localStream || null}
                isLocal
                showVideo={localShowVideo}
                micMuted={!micEnabled}
                onExpand={() =>
                  setZoomed({
                    stream: localStream || null,
                    label: `${localUserName} (You)`,
                    isLocal: true,
                    showVideo: localShowVideo,
                  })
                }
              />
            )}
            {remoteUsers.map((peer) => {
              const peerStream = remoteStreams?.[peer.id] || null;
              const remoteMedia = remoteMediaStates?.[peer.id];
              const showVideo =
                hasLiveVideo(peerStream) && (remoteMedia ? remoteMedia.videoEnabled : true);
              return (
                <VideoTile
                  key={peer.id}
                  name={peer.name}
                  stream={peerStream}
                  showVideo={showVideo}
                  micMuted={remoteMedia ? !remoteMedia.micEnabled : false}
                  onExpand={() =>
                    setZoomed({
                      stream: peerStream,
                      label: peer.name,
                      isLocal: false,
                      showVideo,
                    })
                  }
                />
              );
            })}
            {!localUserName && remoteUsers.length === 0 && (
              <p className="px-2 text-xs text-muted-foreground">No participants connected.</p>
            )}
          </div>
        </div>
      )}

      {zoomed && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setZoomed(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative aspect-video w-full max-w-4xl overflow-hidden rounded-xl border border-border bg-[#141416]"
          >
            <button
              type="button"
              onClick={() => setZoomed(null)}
              aria-label="Close video"
              className="absolute right-3 top-3 z-10 inline-flex size-8 items-center justify-center rounded-md bg-black/70 text-white hover:bg-black/90"
            >
              <X className="size-4" />
            </button>
            <video
              ref={zoomedVideoRef}
              autoPlay
              playsInline
              muted
              className={`size-full object-cover ${zoomed.isLocal ? "-scale-x-100" : ""} ${zoomed.showVideo ? "block" : "hidden"}`}
            />
            {!zoomed.showVideo && (
              <span className="flex size-full items-center justify-center">
                <ParticipantAvatar name={zoomed.label} className="size-16 text-xl" />
              </span>
            )}
            <span className="absolute bottom-3 left-3 rounded bg-black/70 px-2.5 py-1 text-xs font-medium text-white">
              {zoomed.label}
            </span>
          </div>
        </div>
      )}
    </section>
  );
};
