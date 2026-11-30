import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  Ban,
  Check,
  Disc3,
  DoorClosed,
  Flag,
  Loader2,
  Plus,
  Radio,
  Search,
  Shield,
  Trash2,
  Unlock,
  Users,
  X,
} from 'lucide-react';
import { AppShell } from '@/components/layout';
import { CreateRoomModal } from '@/components/features/room/CreateRoomModal';
import {
  Avatar,
  Badge,
  Button,
  Card,
  Input,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@/components/ui';
import { cn } from '@/lib/utils';
import { adminService, ReportStatus } from '@/services/admin.service';
import { getApiErrorMessage } from '@/services/api';
import { RoomGenre } from '@/types/ui';

const PRESET_GENRES: RoomGenre[] = ['Lo-fi', 'Indie', 'Chillhop', 'Acoustic', 'Deep Focus'];

export function AdminDashboardPage() {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<'reports' | 'users' | 'presets'>('reports');
  const [reportFilter, setReportFilter] = useState<ReportStatus>('PENDING');
  const [userSearch, setUserSearch] = useState('');
  const [userStatusFilter, setUserStatusFilter] = useState<'' | 'ACTIVE' | 'BANNED'>('');
  const [createRoomOpen, setCreateRoomOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // New preset form state
  const [presetTitle, setPresetTitle] = useState('');
  const [presetGenre, setPresetGenre] = useState<RoomGenre>('Lo-fi');
  const [presetSource, setPresetSource] = useState<'YOUTUBE' | 'SOUNDCLOUD'>('YOUTUBE');
  const [presetUrl, setPresetUrl] = useState('');

  const showNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 3500);
  };

  const { data: stats } = useQuery({
    queryKey: ['admin-stats'],
    queryFn: () => adminService.getStats(),
  });

  const { data: reports = [], isLoading: reportsLoading } = useQuery({
    queryKey: ['admin-reports', reportFilter],
    queryFn: () => adminService.listReports(reportFilter),
    enabled: activeTab === 'reports',
  });

  const { data: usersData, isLoading: usersLoading } = useQuery({
    queryKey: ['admin-users', userSearch, userStatusFilter],
    queryFn: () =>
      adminService.listUsers({
        search: userSearch.trim() || undefined,
        status: userStatusFilter || undefined,
      }),
    enabled: activeTab === 'users',
  });

  const { data: presets = [], isLoading: presetsLoading } = useQuery({
    queryKey: ['admin-presets'],
    queryFn: () => adminService.listAllPresets(),
    enabled: activeTab === 'presets',
  });

  const resolveReportMutation = useMutation({
    mutationFn: (vars: {
      id: string;
      status: 'RESOLVED' | 'DISMISSED';
      action?: 'NONE' | 'BAN_USER' | 'CLOSE_ROOM';
    }) => adminService.resolveReport(vars.id, { status: vars.status, action: vars.action }),
    onSuccess: () => {
      showNotice('Đã cập nhật trạng thái báo cáo.');
      void queryClient.invalidateQueries({ queryKey: ['admin-reports'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-stats'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-users'] });
    },
    onError: (err) => showNotice(getApiErrorMessage(err)),
  });

  const userStatusMutation = useMutation({
    mutationFn: (vars: { id: string; accountStatus: 'ACTIVE' | 'BANNED' }) =>
      adminService.updateUserStatus(vars.id, vars.accountStatus),
    onSuccess: () => {
      showNotice('Đã cập nhật trạng thái tài khoản.');
      void queryClient.invalidateQueries({ queryKey: ['admin-users'] });
    },
    onError: (err) => showNotice(getApiErrorMessage(err)),
  });

  const createPresetMutation = useMutation({
    mutationFn: () =>
      adminService.createPreset({
        title: presetTitle.trim(),
        genreTag: presetGenre,
        sourceType: presetSource,
        trackUrl: presetUrl.trim(),
        isActive: true,
      }),
    onSuccess: () => {
      setPresetTitle('');
      setPresetUrl('');
      showNotice('Đã thêm bài nhạc mẫu mới.');
      void queryClient.invalidateQueries({ queryKey: ['admin-presets'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-stats'] });
      void queryClient.invalidateQueries({ queryKey: ['presets'] });
    },
    onError: (err) => showNotice(getApiErrorMessage(err)),
  });

  const togglePresetMutation = useMutation({
    mutationFn: (vars: { id: string; isActive: boolean }) =>
      adminService.updatePreset(vars.id, { isActive: vars.isActive }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin-presets'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-stats'] });
      void queryClient.invalidateQueries({ queryKey: ['presets'] });
    },
    onError: (err) => showNotice(getApiErrorMessage(err)),
  });

  const deletePresetMutation = useMutation({
    mutationFn: (id: string) => adminService.deletePreset(id),
    onSuccess: () => {
      showNotice('Đã xóa bài nhạc mẫu.');
      void queryClient.invalidateQueries({ queryKey: ['admin-presets'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-stats'] });
      void queryClient.invalidateQueries({ queryKey: ['presets'] });
    },
    onError: (err) => showNotice(getApiErrorMessage(err)),
  });

  const statCards = [
    { label: 'Tổng người dùng', value: stats?.totalUsers ?? '—', icon: Users, color: 'text-primary-hover' },
    { label: 'Phòng đang mở', value: stats?.activeRooms ?? '—', icon: Radio, color: 'text-success' },
    { label: 'Báo cáo chờ duyệt', value: stats?.pendingReports ?? '—', icon: Flag, color: 'text-danger' },
    { label: 'Nhạc mẫu kích hoạt', value: stats?.activePresets ?? '—', icon: Disc3, color: 'text-accent-hover' },
  ];

  return (
    <AppShell onOpenCreateRoom={() => setCreateRoomOpen(true)}>
      <div className="mx-auto max-w-6xl p-4 sm:p-6 lg:p-8 space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-text-primary flex items-center gap-2">
              <Shield className="h-6 w-6 text-primary-hover" />
              Admin Dashboard
            </h1>
            <p className="text-xs text-text-muted mt-1">
              Quản trị báo cáo vi phạm, tài khoản người dùng và kho nhạc mẫu hệ thống.
            </p>
          </div>
          <Badge variant="primary">Administrator</Badge>
        </header>

        {notice && (
          <div className="flex items-center gap-2 rounded-lg border border-primary/40 bg-primary/15 px-3 py-2 text-xs text-text-primary">
            <AlertCircle className="h-4 w-4 text-primary-hover shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        {/* 4 Stats Cards */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {statCards.map((item) => {
            const Icon = item.icon;
            return (
              <Card key={item.label} className="p-4 flex items-center justify-between">
                <div className="space-y-1">
                  <p className="text-xs text-text-muted">{item.label}</p>
                  <p className="font-mono text-2xl font-bold text-text-primary">{item.value}</p>
                </div>
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-surface-elevated border border-border">
                  <Icon className={cn('h-5 w-5', item.color)} />
                </div>
              </Card>
            );
          })}
        </section>

        {/* 3 Admin Tabs */}
        <Tabs
          value={activeTab}
          onValueChange={(v) => setActiveTab(v as 'reports' | 'users' | 'presets')}
          className="space-y-4"
        >
          <TabsList className="w-full sm:w-auto">
            <TabsTrigger value="reports">
              <Flag className="h-3.5 w-3.5" />
              Báo cáo vi phạm
            </TabsTrigger>
            <TabsTrigger value="users">
              <Users className="h-3.5 w-3.5" />
              Người dùng
            </TabsTrigger>
            <TabsTrigger value="presets">
              <Disc3 className="h-3.5 w-3.5" />
              Kho nhạc mẫu
            </TabsTrigger>
          </TabsList>

          {/* TAB 1: REPORTS */}
          <TabsContent value="reports" className="space-y-4">
            <div className="flex flex-wrap gap-1.5">
              {(['PENDING', 'RESOLVED', 'DISMISSED'] as ReportStatus[]).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setReportFilter(st)}
                  className={cn(
                    'rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer',
                    reportFilter === st
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'bg-surface border-border text-text-muted hover:text-text-primary',
                  )}
                >
                  {st === 'PENDING' ? 'Chờ duyệt' : st === 'RESOLVED' ? 'Đã xử lý' : 'Đã bỏ qua'}
                </button>
              ))}
            </div>

            {reportsLoading ? (
              <div className="flex items-center justify-center py-10 text-xs text-text-muted gap-2">
                <Loader2 className="h-4 w-4 animate-spin" />
                Đang tải báo cáo...
              </div>
            ) : reports.length === 0 ? (
              <Card className="border-dashed p-8 text-center text-xs text-text-muted">
                Không có báo cáo nào trong mục này.
              </Card>
            ) : (
              <div className="space-y-3">
                {reports.map((rep) => (
                  <Card key={rep.id} className="p-4 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant={rep.targetType === 'USER' ? 'accent' : 'primary'}>
                            {rep.targetType}
                          </Badge>
                          <span className="font-mono text-[11px] text-text-subtle">
                            Target: {rep.targetId}
                          </span>
                        </div>
                        <p className="text-sm text-text-primary">{rep.reason}</p>
                        <p className="text-[11px] text-text-muted">
                          Báo cáo bởi <span className="text-text-secondary">@{rep.reporter.username}</span>{' '}
                          • {new Date(rep.createdAt).toLocaleString('vi-VN')}
                          {rep.resolver && ` • Xử lý bởi @${rep.resolver.username}`}
                        </p>
                      </div>

                      {rep.status === 'PENDING' && (
                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={resolveReportMutation.isPending}
                            onClick={() =>
                              resolveReportMutation.mutate({ id: rep.id, status: 'DISMISSED', action: 'NONE' })
                            }
                            className="h-8 text-xs"
                          >
                            <X className="h-3.5 w-3.5" />
                            Bỏ qua
                          </Button>
                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={resolveReportMutation.isPending}
                            onClick={() =>
                              resolveReportMutation.mutate({ id: rep.id, status: 'RESOLVED', action: 'NONE' })
                            }
                            className="h-8 text-xs"
                          >
                            <Check className="h-3.5 w-3.5" />
                            Đã xử lý
                          </Button>
                          {rep.targetType === 'USER' ? (
                            <Button
                              variant="danger"
                              size="sm"
                              disabled={resolveReportMutation.isPending}
                              onClick={() =>
                                resolveReportMutation.mutate({
                                  id: rep.id,
                                  status: 'RESOLVED',
                                  action: 'BAN_USER',
                                })
                              }
                              className="h-8 text-xs"
                            >
                              <Ban className="h-3.5 w-3.5" />
                              Khóa tài khoản
                            </Button>
                          ) : (
                            <Button
                              variant="danger"
                              size="sm"
                              disabled={resolveReportMutation.isPending}
                              onClick={() =>
                                resolveReportMutation.mutate({
                                  id: rep.id,
                                  status: 'RESOLVED',
                                  action: 'CLOSE_ROOM',
                                })
                              }
                              className="h-8 text-xs"
                            >
                              <DoorClosed className="h-3.5 w-3.5" />
                              Đóng phòng
                            </Button>
                          )}
                        </div>
                      )}
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </TabsContent>

          {/* TAB 2: USERS */}
          <TabsContent value="users" className="space-y-4">
            <div className="flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between">
              <div className="relative w-full sm:max-w-xs">
                <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-text-subtle" />
                <Input
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Tìm theo username hoặc email..."
                  aria-label="Tìm người dùng"
                  className="pl-9"
                />
              </div>

              <div className="flex gap-1.5">
                {(['', 'ACTIVE', 'BANNED'] as const).map((st) => (
                  <button
                    key={st || 'ALL'}
                    type="button"
                    onClick={() => setUserStatusFilter(st)}
                    className={cn(
                      'rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer',
                      userStatusFilter === st
                        ? 'bg-primary text-primary-foreground border-primary'
                        : 'bg-surface border-border text-text-muted hover:text-text-primary',
                    )}
                  >
                    {st === '' ? 'Tất cả' : st}
                  </button>
                ))}
              </div>
            </div>

            {usersLoading ? (
              <div className="flex items-center justify-center py-10 text-xs text-text-muted gap-2">
                <Loader2 className="h-4 w-4 animate-spin" />
                Đang tải danh sách người dùng...
              </div>
            ) : (
              <div className="space-y-2">
                {(usersData?.users ?? []).map((u) => (
                  <Card
                    key={u.id}
                    className="p-3.5 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar src={u.avatarUrl ?? undefined} name={u.username} size="sm" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-sm font-semibold text-text-primary">
                            @{u.username}
                          </span>
                          <Badge variant={u.role === 'ADMIN' ? 'primary' : 'outline'}>
                            {u.role}
                          </Badge>
                          <Badge variant={u.accountStatus === 'ACTIVE' ? 'success' : 'danger'}>
                            {u.accountStatus}
                          </Badge>
                        </div>
                        <p className="truncate text-xs text-text-muted">{u.email}</p>
                      </div>
                    </div>

                    <Button
                      variant={u.accountStatus === 'ACTIVE' ? 'danger' : 'secondary'}
                      size="sm"
                      disabled={u.role === 'ADMIN' || userStatusMutation.isPending}
                      onClick={() =>
                        userStatusMutation.mutate({
                          id: u.id,
                          accountStatus: u.accountStatus === 'ACTIVE' ? 'BANNED' : 'ACTIVE',
                        })
                      }
                      className="h-8 text-xs"
                    >
                      {u.accountStatus === 'ACTIVE' ? (
                        <>
                          <Ban className="h-3.5 w-3.5" />
                          Khóa
                        </>
                      ) : (
                        <>
                          <Unlock className="h-3.5 w-3.5" />
                          Mở khóa
                        </>
                      )}
                    </Button>
                  </Card>
                ))}
              </div>
            )}
          </TabsContent>

          {/* TAB 3: PRESET TRACKS */}
          <TabsContent value="presets" className="space-y-4">
            <Card className="p-4">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  createPresetMutation.mutate();
                }}
                className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end"
              >
                <div className="md:col-span-4 space-y-1">
                  <label className="text-[11px] font-medium text-text-secondary">Tên bài hát</label>
                  <Input
                    value={presetTitle}
                    onChange={(e) => setPresetTitle(e.target.value)}
                    required
                    placeholder="Lofi Chill Radio..."
                  />
                </div>
                <div className="md:col-span-4 space-y-1">
                  <label className="text-[11px] font-medium text-text-secondary">
                    URL (YouTube / SoundCloud)
                  </label>
                  <Input
                    value={presetUrl}
                    onChange={(e) => setPresetUrl(e.target.value)}
                    required
                    type="url"
                    placeholder="https://www.youtube.com/watch?v=..."
                  />
                </div>
                <div className="md:col-span-2 space-y-1">
                  <label className="text-[11px] font-medium text-text-secondary">Thể loại</label>
                  <select
                    value={presetGenre}
                    onChange={(e) => setPresetGenre(e.target.value as RoomGenre)}
                    className="h-10 w-full rounded-md border border-border bg-surface-elevated px-2.5 text-xs text-text-primary"
                  >
                    {PRESET_GENRES.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="md:col-span-2 flex gap-1.5">
                  <select
                    value={presetSource}
                    onChange={(e) => setPresetSource(e.target.value as 'YOUTUBE' | 'SOUNDCLOUD')}
                    aria-label="Nguồn phát"
                    className="h-10 w-full rounded-md border border-border bg-surface-elevated px-2 text-xs text-text-primary"
                  >
                    <option value="YOUTUBE">YT</option>
                    <option value="SOUNDCLOUD">SC</option>
                  </select>
                  <Button
                    type="submit"
                    variant="primary"
                    disabled={createPresetMutation.isPending}
                    className="h-10 px-3 shrink-0"
                  >
                    <Plus className="h-4 w-4" />
                  </Button>
                </div>
              </form>
            </Card>

            {presetsLoading ? (
              <div className="flex items-center justify-center py-10 text-xs text-text-muted gap-2">
                <Loader2 className="h-4 w-4 animate-spin" />
                Đang tải kho nhạc mẫu...
              </div>
            ) : (
              <div className="space-y-2">
                {presets.map((p) => (
                  <Card
                    key={p.id}
                    className="p-3.5 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-2">
                        <Badge variant="primary">{p.genreTag}</Badge>
                        <Badge variant="outline">{p.sourceType}</Badge>
                        <Badge variant={p.isActive ? 'success' : 'danger'}>
                          {p.isActive ? 'Hiển thị' : 'Đang ẩn'}
                        </Badge>
                      </div>
                      <p className="truncate text-sm font-medium text-text-primary">{p.title}</p>
                      <p className="truncate text-[11px] font-mono text-text-subtle">{p.trackUrl}</p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={togglePresetMutation.isPending}
                        onClick={() =>
                          togglePresetMutation.mutate({ id: p.id, isActive: !p.isActive })
                        }
                        className="h-8 text-xs"
                      >
                        {p.isActive ? 'Ẩn' : 'Bật'}
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        disabled={deletePresetMutation.isPending}
                        onClick={() => deletePresetMutation.mutate(p.id)}
                        aria-label="Xóa bài mẫu"
                        className="h-8 w-8 text-text-muted hover:text-danger hover:bg-danger/15"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </TabsContent>
        </Tabs>
      </div>

      <CreateRoomModal open={createRoomOpen} onOpenChange={setCreateRoomOpen} />
    </AppShell>
  );
}

export default AdminDashboardPage;
