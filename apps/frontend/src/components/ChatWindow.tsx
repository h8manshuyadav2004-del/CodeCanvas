import { Send, ImagePlus, X, Bot, MessageSquare } from "lucide-react";
import { useState, useRef, useEffect } from "react";
import ReactMarkdown from "react-markdown";

export interface ChatMessage {
  id: string;
  text: string;
  senderId: string;
  senderName: string;
  timestamp: number;
  imageUrl?: string;
  isAi?: boolean;
}

interface ChatWindowProps {
  messages: ChatMessage[];
  localUserId: string;
  onSendMessage: (text: string, imageUrl?: string) => void;
}

export const ChatWindow = ({ messages, localUserId, onSendMessage }: ChatWindowProps) => {
  const [inputValue, setInputValue] = useState("");
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const endOfMessagesRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    endOfMessagesRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleImageSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (loadEvent) => {
      const image = new Image();
      image.onload = () => {
        const canvas = document.createElement("canvas");
        const ratio = Math.min(1, 800 / Math.max(image.width, image.height));
        canvas.width = image.width * ratio;
        canvas.height = image.height * ratio;
        canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
        setSelectedImage(canvas.toDataURL("image/jpeg", 0.6));
      };
      image.src = loadEvent.target?.result as string;
    };
    reader.readAsDataURL(file);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleSend = (event?: React.FormEvent) => {
    event?.preventDefault();
    if (!inputValue.trim() && !selectedImage) return;
    onSendMessage(inputValue.trim(), selectedImage || undefined);
    setInputValue("");
    setSelectedImage(null);
  };

  const formatTime = (timestamp: number) =>
    new Date(timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-between border-b border-border px-3 py-2.5">
        <h2 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Team chat
        </h2>
        <MessageSquare className="size-3.5 text-muted-foreground" />
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 py-3">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center text-muted-foreground">
            <MessageSquare className="mb-2 size-5 opacity-60" />
            <p className="text-xs font-medium text-foreground">No messages yet</p>
            <p className="mt-0.5 text-[11px]">Share a snippet or ask Gemini AI.</p>
          </div>
        ) : (
          messages.map((message) => {
            const isLocal = message.senderId === localUserId;
            const isAi = message.isAi || message.senderId === "ai-assistant";
            const wrapperClass = isLocal ? "ml-auto items-end" : "mr-auto items-start";
            const bubbleClass = isLocal
              ? "bg-primary text-primary-foreground"
              : isAi
                ? "border border-violet-400/20 bg-violet-400/10 text-violet-100"
                : "bg-muted text-foreground";
            return (
              <article key={message.id} className={`flex max-w-[92%] flex-col ${wrapperClass}`}>
                <p className="mb-0.5 flex items-center gap-1 text-[10px] text-muted-foreground">
                  {isAi && <Bot className="size-3 text-violet-300" />}
                  {isLocal ? "You" : message.senderName}
                  <span>·</span>
                  {formatTime(message.timestamp)}
                </p>
                <div className={`rounded-lg px-2.5 py-1.5 text-xs leading-5 ${bubbleClass}`}>
                  {message.imageUrl && (
                    <a href={message.imageUrl} target="_blank" rel="noopener noreferrer">
                      <img
                        src={message.imageUrl}
                        alt="Shared attachment"
                        className="mb-1.5 max-h-48 max-w-full rounded object-contain"
                      />
                    </a>
                  )}
                  {message.text &&
                    (isAi ? (
                      <ReactMarkdown
                        components={{
                          code({ inline, children, ...props }: any) {
                            return inline ? (
                              <code className="rounded bg-black/25 px-1 py-0.5 font-mono text-[11px]" {...props}>
                                {children}
                              </code>
                            ) : (
                              <pre className="mt-1.5 overflow-x-auto rounded bg-black/35 p-2 text-[11px]">
                                <code {...props}>{children}</code>
                              </pre>
                            );
                          },
                          p({ children }) {
                            return <p className="mb-1.5 last:mb-0">{children}</p>;
                          },
                        }}
                      >
                        {message.text}
                      </ReactMarkdown>
                    ) : (
                      <span>{message.text}</span>
                    ))}
                </div>
              </article>
            );
          })
        )}
        <div ref={endOfMessagesRef} />
      </div>

      <div className="border-t border-border p-2">
        {selectedImage && (
          <div className="relative mb-2 w-fit">
            <img src={selectedImage} alt="Selected attachment preview" className="max-h-24 rounded border border-border" />
            <button
              type="button"
              aria-label="Remove selected image"
              onClick={() => setSelectedImage(null)}
              className="absolute right-1 top-1 inline-flex size-5 items-center justify-center rounded bg-black/70 text-white"
            >
              <X className="size-3" />
            </button>
          </div>
        )}
        <form onSubmit={handleSend} className="flex items-center gap-1.5">
          <input ref={fileInputRef} type="file" hidden accept="image/*" onChange={handleImageSelect} />
          <button
            type="button"
            aria-label="Attach image"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <ImagePlus className="size-4" />
          </button>
          <input
            value={inputValue}
            onChange={(event) => setInputValue(event.target.value)}
            placeholder="Message the room..."
            className="h-8 min-w-0 flex-1 rounded-md border border-border bg-muted/60 px-2.5 text-xs text-foreground outline-none placeholder:text-muted-foreground focus:border-primary"
          />
          <button
            type="submit"
            aria-label="Send message"
            disabled={!inputValue.trim() && !selectedImage}
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-40"
          >
            <Send className="size-3.5" />
          </button>
        </form>
      </div>
    </div>
  );
};
