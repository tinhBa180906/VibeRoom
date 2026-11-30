import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  Loader2,
  Search,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  Avatar,
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@/components/ui';
import { getApiErrorMessage } from '@/services/api';
import { friendService } from '@/services/friend.service';

export interface FriendsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function FriendsModal({ open, onOpenChange }: FriendsModalProps) {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<'search' | 'requests' | 'friends'>('search');
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query.trim()), 300);
    return () => clearTimeout(timer);
  }, [query]);

  const { data: overview } = useQuery({
    queryKey: ['friends'],
    queryFn: () => friendService.getFriendsOverview(),
    enabled: open,
  });

  const { data: searchResults = [], isFetching: searching } = useQuery({
    queryKey: ['user-search', debouncedQuery],
    queryFn: () => friendService.searchUsers(debouncedQuery),
    enabled: open && debouncedQuery.length >= 1,
  });

  const invalidateAll = () => {
    void queryClient.invalidateQueries({ queryKey: ['friends'] });
    void queryClient.invalidateQueries({ queryKey: ['user-search'] });
  };

  const sendRequestMutation = useMutation({
    mutationFn: (addresseeId: string) => friendService.sendRequest(addresseeId),
    onSuccess: () => {
      setFeedback('Đã gửi lời mời kết bạn!');
      invalidateAll();
    },
    onError: (err) => setFeedback(getApiErrorMessage(err)),
  });

  const acceptMutation = useMutation({
    mutationFn: (id: string) => friendService.acceptRequest(id),
    onSuccess: () => {
      setFeedback('Đã trở thành bạn bè!');
      invalidateAll();
    },
    onError: (err) => setFeedback(getApiErrorMessage(err)),
  });

  const removeMutation = useMutation({
    mutationFn: (id: string) => friendService.removeFriendship(id),
    onSuccess: () => {
      setFeedback('Đã cập nhật danh sách bạn bè.');
      invalidateAll();
    },
    onError: (err) => setFeedback(getApiErrorMessage(err)),
  });

  const incoming = overview?.incomingRequests ?? [];
  const outgoing = overview?.outgoingRequests ?? [];
  const friends = overview?.friends ?? [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent onClose={() => onOpenChange(false)} className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Users className="h-5 w-5 text-primary-hover" />
            Quản lý Bạn bè
          </DialogTitle>
          <DialogDescription>
            Tìm kiếm người dùng theo username, duyệt lời mời kết bạn và theo dõi phòng công khai.
          </DialogDescription>
        </DialogHeader>

        {feedback && (
          <div className="mb-3 rounded-lg border border-primary/30 bg-primary/10 px-3 py-2 text-xs text-text-secondary">
            {feedback}
          </div>
        )}

        <Tabs
          value={tab}
          onValueChange={(v) => {
            setTab(v as 'search' | 'requests' | 'friends');
            setFeedback(null);
          }}
        >
          <TabsList className="w-full mb-3">
            <TabsTrigger value="search">Tìm bạn</TabsTrigger>
            <TabsTrigger value="requests">
              Lời mời ({incoming.length})
            </TabsTrigger>
            <TabsTrigger value="friends">Bạn bè ({friends.length})</TabsTrigger>
          </TabsList>

          {/* Search Tab */}
          <TabsContent value="search" className="space-y-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-text-subtle" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Nhập username cần tìm..."
                aria-label="Tìm người dùng theo username"
                className="pl-9"
              />
            </div>

            <div className="max-h-64 overflow-y-auto space-y-2 pr-1">
              {searching ? (
                <div className="flex items-center justify-center py-6 text-xs text-text-muted gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Đang tìm kiếm...
                </div>
              ) : debouncedQuery.length === 0 ? (
                <p className="py-6 text-center text-xs text-text-muted">
                  Nhập ít nhất 1 ký tự để tìm kiếm người dùng VibeRoom.
                </p>
              ) : searchResults.length === 0 ? (
                <p className="py-6 text-center text-xs text-text-muted">
                  Không tìm thấy người dùng nào khớp với &ldquo;{debouncedQuery}&rdquo;.
                </p>
              ) : (
                searchResults.map((u) => (
                  <div
                    key={u.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background/50 p-2.5"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar src={u.avatarUrl ?? undefined} name={u.username} size="sm" />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-text-primary">
                          @{u.username}
                        </p>
                        {u.statusNote && (
                          <p className="truncate text-[11px] text-text-muted">{u.statusNote}</p>
                        )}
                      </div>
                    </div>

                    <div className="shrink-0">
                      {u.relationStatus === 'ACCEPTED' ? (
                        <Badge variant="success">
                          <UserCheck className="h-3 w-3" />
                          Bạn bè
                        </Badge>
                      ) : u.relationStatus === 'PENDING_SENT' ? (
                        <Badge variant="outline">Đã gửi</Badge>
                      ) : u.relationStatus === 'PENDING_RECEIVED' && u.friendshipId ? (
                        <Button
                          variant="primary"
                          size="sm"
                          disabled={acceptMutation.isPending}
                          onClick={() => acceptMutation.mutate(u.friendshipId!)}
                          className="h-7 text-xs"
                        >
                          Chấp nhận
                        </Button>
                      ) : u.relationStatus === 'BLOCKED' ? (
                        <Badge variant="danger">Đã chặn</Badge>
                      ) : (
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={sendRequestMutation.isPending}
                          onClick={() => sendRequestMutation.mutate(u.id)}
                          className="h-7 text-xs"
                        >
                          <UserPlus className="h-3.5 w-3.5" />
                          Kết bạn
                        </Button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </TabsContent>

          {/* Requests Tab */}
          <TabsContent value="requests" className="max-h-72 overflow-y-auto space-y-4 pr-1">
            <div className="space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-text-subtle">
                Lời mời đến ({incoming.length})
              </p>
              {incoming.length === 0 ? (
                <p className="text-xs text-text-muted py-2">Không có lời mời nào đang chờ.</p>
              ) : (
                incoming.map((req) => (
                  <div
                    key={req.friendshipId}
                    className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background/50 p-2.5"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar src={req.avatarUrl ?? undefined} name={req.username} size="sm" />
                      <span className="truncate text-xs font-medium text-text-primary">
                        @{req.username}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button
                        variant="primary"
                        size="sm"
                        disabled={acceptMutation.isPending}
                        onClick={() => acceptMutation.mutate(req.friendshipId)}
                        className="h-7 px-2.5 text-xs"
                      >
                        <Check className="h-3.5 w-3.5" />
                        Đồng ý
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        disabled={removeMutation.isPending}
                        onClick={() => removeMutation.mutate(req.friendshipId)}
                        aria-label="Từ chối"
                        className="h-7 w-7 text-text-muted hover:text-danger"
                      >
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </div>

            {outgoing.length > 0 && (
              <div className="space-y-2 border-t border-border pt-3">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-text-subtle">
                  Đã gửi ({outgoing.length})
                </p>
                {outgoing.map((req) => (
                  <div
                    key={req.friendshipId}
                    className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background/40 p-2.5"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar src={req.avatarUrl ?? undefined} name={req.username} size="sm" />
                      <span className="truncate text-xs text-text-secondary">@{req.username}</span>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={removeMutation.isPending}
                      onClick={() => removeMutation.mutate(req.friendshipId)}
                      className="h-7 text-xs text-text-muted hover:text-danger"
                    >
                      Hủy lời mời
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </TabsContent>

          {/* Friends List Tab */}
          <TabsContent value="friends" className="max-h-72 overflow-y-auto space-y-2 pr-1">
            {friends.length === 0 ? (
              <p className="py-6 text-center text-xs text-text-muted">
                Bạn chưa kết bạn với ai. Hãy sang tab &ldquo;Tìm bạn&rdquo; để kết nối nhé!
              </p>
            ) : (
              friends.map((f) => (
                <div
                  key={f.friendshipId}
                  className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background/50 p-2.5"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar
                      src={f.avatarUrl ?? undefined}
                      name={f.username}
                      status={f.currentRoom ? 'listening' : 'online'}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-text-primary">
                        @{f.username}
                      </p>
                      <p className="truncate text-[11px] text-text-muted">
                        {f.currentRoom
                          ? `Đang nghe tại: ${f.currentRoom.title}`
                          : (f.statusNote ?? 'Đang trực tuyến')}
                      </p>
                    </div>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    disabled={removeMutation.isPending}
                    onClick={() => removeMutation.mutate(f.friendshipId)}
                    aria-label={`Hủy kết bạn với ${f.username}`}
                    className="h-7 w-7 text-text-muted hover:text-danger"
                  >
                    <UserMinus className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ))
            )}
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
