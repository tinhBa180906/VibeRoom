import { useEffect, useRef, useState } from 'react';
import { AlertCircle, MicOff, Send, Smile } from 'lucide-react';
import { Button, Input, ScrollArea } from '@/components/ui';
import { RealtimeMessage } from '@/stores/roomStore';

export interface LiveChatBoxProps {
  messages: RealtimeMessage[];
  isMuted: boolean;
  errorMessage?: string | null;
  onSendMessage: (content: string) => void;
}

function formatMessageTime(isoString: string): string {
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function LiveChatBox({
  messages,
  isMuted,
  errorMessage,
  onSendMessage,
}: LiveChatBoxProps) {
  const [text, setText] = useState('');
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isMuted) return;
    const trimmed = text.trim();
    if (!trimmed) return;
    onSendMessage(trimmed);
    setText('');
  };

  return (
    <div className="flex h-full flex-col min-h-0">
      {/* Messages Stream */}
      <ScrollArea className="flex-1 p-3 space-y-2.5">
        {messages.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border p-6 text-center text-xs text-text-muted">
            Chưa có tin nhắn nào. Hãy gửi lời chào tới mọi người trong phòng!
          </div>
        ) : (
          messages.map((msg) => {
            if (msg.messageType === 'SYSTEM') {
              return (
                <div key={msg.id} className="flex justify-center py-0.5">
                  <span className="rounded-full bg-surface-elevated/90 border border-border px-3 py-0.5 text-[11px] text-text-muted text-center">
                    {msg.content}
                  </span>
                </div>
              );
            }

            return (
              <div
                key={msg.id}
                className="rounded-lg bg-background/45 border border-border/60 px-3 py-2 space-y-0.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-primary-hover">
                    @{msg.user?.username ?? 'member'}
                  </span>
                  <span className="font-mono text-[10px] text-text-subtle">
                    {formatMessageTime(msg.createdAt)}
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-text-secondary break-words">
                  {msg.content}
                </p>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </ScrollArea>

      {/* Message Input */}
      <form onSubmit={handleSubmit} className="border-t border-border p-3 space-y-1.5">
        {isMuted && (
          <div className="flex items-center gap-1.5 rounded-md border border-accent/40 bg-accent/10 px-2.5 py-1.5 text-[11px] text-accent-hover">
            <MicOff className="h-3.5 w-3.5 shrink-0" />
            <span>Bạn đang bị Chủ phòng tắt quyền trò chuyện.</span>
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="flex items-center gap-1.5 rounded-md border border-danger/40 bg-danger/10 px-2.5 py-1.5 text-[11px] text-danger"
          >
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Input
              value={text}
              onChange={(e) => setText(e.target.value)}
              disabled={isMuted}
              placeholder={isMuted ? 'Quyền chat đang bị tắt...' : 'Nhắn tin hoặc @username...'}
              aria-label="Nhập tin nhắn"
              maxLength={300}
              className="h-10 sm:h-9 pr-9 text-base sm:text-xs"
            />
            <button
              type="button"
              disabled={isMuted}
              onClick={() => setText((prev) => `${prev} 🎧`.trimStart())}
              aria-label="Chèn biểu cảm"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-text-subtle hover:text-accent cursor-pointer disabled:opacity-40"
            >
              <Smile className="h-4 w-4" />
            </button>
          </div>
          <Button
            type="submit"
            variant="primary"
            size="icon"
            disabled={isMuted}
            aria-label="Gửi tin nhắn"
            className="h-10 w-10 sm:h-9 sm:w-9 shrink-0"
          >
            <Send className="h-4 w-4" />
          </Button>
        </div>
        <p className="text-[10px] text-text-subtle">Hỗ trợ @username • Giới hạn 5 tin / 10s (BR-07)</p>
      </form>
    </div>
  );
}
