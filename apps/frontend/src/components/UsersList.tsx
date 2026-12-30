import { Check, Copy, Link, Users, UserX } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ParticipantAvatar } from "@/components/ui/participant-avatar";
import { copyToClipboard } from "@/lib/clipboard";

interface User {
  id: string;
  name: string;
}

interface UserListProps {
  users: User[];
  roomId: string;
  localUserId?: string;
  localUserName?: string;
  ownerId?: string | null;
  onKickUser?: (targetUserId: string, targetName: string) => void;
}

export const UserList = ({
  users,
  roomId,
  localUserId,
  localUserName,
  ownerId,
  onKickUser,
}: UserListProps) => {
  const [copiedKey, setCopiedKey] = useState<"id" | "link" | null>(null);
  const remoteUsers = users.filter((user) => user.id !== localUserId);
  const isLocalOwner = Boolean(ownerId && localUserId && ownerId === localUserId);

  const handleCopy = async (kind: "id" | "link") => {
    const value = kind === "id" ? roomId : `${window.location.origin}/${roomId}`;
    const ok = await copyToClipboard(value);
    if (ok) {
      setCopiedKey(kind);
      toast.success(kind === "id" ? "Room ID copied" : "Invite link copied");
      setTimeout(() => setCopiedKey(null), 2000);
    } else {
      toast.error(kind === "id" ? "Failed to copy room ID" : "Failed to copy invite link");
    }
  };

  const renderParticipant = (participant: User, isLocal: boolean) => {
    const isOwner = Boolean(ownerId && participant.id === ownerId);
    const canKick = isLocalOwner && !isLocal && Boolean(onKickUser);

    return (
      <div
        key={participant.id}
        className="flex items-center gap-2.5 rounded-md px-2 py-1.5 transition-colors hover:bg-white/[0.04]"
      >
        <ParticipantAvatar name={participant.name} className="size-7 text-[11px]" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-medium text-foreground">
            {participant.name}
            {isLocal ? <span className="ml-1 text-muted-foreground">(You)</span> : null}
          </p>
          <p className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
            <span className={`size-1.5 rounded-full ${isOwner ? "bg-amber-400" : "bg-emerald-500"}`} />
            {isOwner ? "Owner" : "Collaborator"}
          </p>
        </div>
        {canKick && (
          <button
            type="button"
            title={`Remove ${participant.name}`}
            aria-label={`Remove ${participant.name}`}
            onClick={() => onKickUser?.(participant.id, participant.name)}
            className="inline-flex size-6 shrink-0 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-red-500/15 hover:text-red-400"
          >
            <UserX className="size-3.5" />
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-between border-b border-border px-3 py-2.5">
        <h2 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          People
        </h2>
        <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
          {users.length} online
        </span>
      </div>

      <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto p-1.5">
        {localUserName && renderParticipant({ id: localUserId || "local", name: localUserName }, true)}
        {remoteUsers.map((participantUser) => renderParticipant(participantUser, false))}
        {!localUserName && users.length === 0 && (
          <div className="flex h-32 flex-col items-center justify-center text-center text-xs text-muted-foreground">
            <Users className="mb-2 size-5 opacity-60" />
            No collaborators yet
          </div>
        )}
      </div>

      <div className="space-y-2 border-t border-border p-3">
        <div>
          <p className="mb-1 text-[11px] font-medium text-muted-foreground">Room ID</p>
          <div className="flex items-center gap-1.5 rounded-md border border-border bg-muted/60 px-2 py-1.5">
            <code className="min-w-0 flex-1 select-all truncate font-mono text-[11px] text-foreground">
              {roomId || "Loading..."}
            </code>
            <button
              type="button"
              aria-label="Copy room ID"
              title="Copy room ID"
              onClick={() => handleCopy("id")}
              className="inline-flex size-6 shrink-0 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-background hover:text-foreground"
            >
              {copiedKey === "id" ? <Check className="size-3.5 text-emerald-400" /> : <Copy className="size-3.5" />}
            </button>
          </div>
        </div>
        <button
          type="button"
          onClick={() => handleCopy("link")}
          className="flex w-full items-center justify-center gap-1.5 rounded-md border border-border bg-muted/40 px-2.5 py-1.5 text-[11px] font-medium text-foreground transition-colors hover:bg-muted"
        >
          {copiedKey === "link" ? <Check className="size-3.5 text-emerald-400" /> : <Link className="size-3.5 text-muted-foreground" />}
          {copiedKey === "link" ? "Invite link copied" : "Copy invite link"}
        </button>
      </div>
    </div>
  );
};
