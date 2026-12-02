import { useState } from 'react';
import {
  CloudRain,
  Coffee,
  Flame,
  Headphones,
  Laptop,
  LogOut,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import { Avatar } from '@/components/ui';
import { cn } from '@/lib/utils';
import {
  ACTIVITY_ICON_CHOICES,
  ActivityIcon,
  getSeatZoneLabel,
  MAX_ACTIVITY_LENGTH,
  QUICK_VIBE_SPARKS,
  RoomPresence,
  RoomSeatId,
} from '@/stores/roomStore';
import { ActivityIconGlyph } from './ActivityIconGlyph';

export interface SeatMapPanelProps {
  presences: RoomPresence[];
  currentUserId?: string;
  onSelectSeat: (seatId: RoomSeatId | null) => void;
  onUpdateActivity: (activity: string | null, activityIcon?: ActivityIcon | null) => void;
}

interface SeatSlotButtonProps {
  seatId: RoomSeatId;
  seatLabel: string;
  acousticHint: string;
  occupant: RoomPresence | undefined;
  isMine: boolean;
  onSelectSeat: (seatId: RoomSeatId | null) => void;
}

function SeatSlotButton({
  seatId,
  seatLabel,
  acousticHint,
  occupant,
  isMine,
  onSelectSeat,
}: SeatSlotButtonProps) {
  const occupiedByOther = Boolean(occupant && !isMine);

  return (
    <button
      type="button"
      disabled={occupiedByOther}
      onClick={() => onSelectSeat(isMine ? null : seatId)}
      title={
        isMine
          ? 'Ghế của bạn — Bấm để đứng dậy'
          : occupiedByOther
            ? `@${occupant?.username}${occupant?.activity ? ` · ${occupant.activity}` : ''}`
            : `${seatLabel} · ${acousticHint}`
      }
      className={cn(
        'group/seat relative flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left transition-all duration-200',
        !occupant &&
          'border border-dashed border-white/[0.14] bg-white/[0.02] hover:border-white/35 hover:bg-white/[0.055] cursor-pointer',
        occupiedByOther &&
          'border border-white/[0.11] bg-white/[0.04] opacity-90 cursor-not-allowed',
        isMine &&
          'border border-white/35 bg-white/[0.09] shadow-[0_0_24px_rgba(255,255,255,0.08)] cursor-pointer',
      )}
    >
      {occupant ? (
        <>
          <Avatar
            src={occupant.avatarUrl ?? undefined}
            name={occupant.username}
            size="sm"
            status="online"
          />

          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-1.5">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="truncate text-xs font-semibold text-white">
                  @{occupant.username}
                </span>
                {isMine && (
                  <span className="rounded-full bg-white/90 px-1.5 py-0 text-[9px] font-semibold text-zinc-950 shrink-0">
                    Bạn
                  </span>
                )}
              </div>

              {/* 3D Spatial Audio Active Wave Indicator on My Seat */}
              {isMine && (
                <span
                  aria-label="Âm thanh 3D đang kích hoạt"
                  className="inline-flex h-2.5 items-end gap-[1.5px] shrink-0"
                >
                  <span className="h-2 w-[1.5px] rounded-full bg-white/85 animate-eq-bar" />
                  <span
                    style={{ animationDelay: '0.18s' }}
                    className="h-2.5 w-[1.5px] rounded-full bg-white/85 animate-eq-bar"
                  />
                  <span
                    style={{ animationDelay: '0.35s' }}
                    className="h-1.5 w-[1.5px] rounded-full bg-white/85 animate-eq-bar"
                  />
                </span>
              )}
            </div>

            {occupant.activity ? (
              <p className="mt-0.5 flex items-center gap-1 min-w-0 text-[11px] text-white/65">
                <ActivityIconGlyph
                  icon={occupant.activityIcon}
                  className="h-2.5 w-2.5 shrink-0 text-white/60"
                />
                <span className="truncate italic">{occupant.activity}</span>
              </p>
            ) : (
              <p className="mt-0.5 text-[10.5px] text-white/40 whitespace-nowrap">
                {isMine ? 'Chạm lại để đứng dậy' : seatLabel}
              </p>
            )}
          </div>
        </>
      ) : (
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex items-center justify-between gap-2">
            <span className="whitespace-nowrap text-xs font-medium text-white/80 group-hover/seat:text-white transition-colors">
              {seatLabel}
            </span>
            <span className="whitespace-nowrap text-[10px] text-white/30 group-hover/seat:text-white/65 transition-colors">
              Trống
            </span>
          </div>
          <p className="whitespace-nowrap text-[10.5px] text-white/42 group-hover/seat:text-white/65 transition-colors">
            {acousticHint}
          </p>
        </div>
      )}
    </button>
  );
}

export function SeatMapPanel({
  presences,
  currentUserId,
  onSelectSeat,
  onUpdateActivity,
}: SeatMapPanelProps) {
  const seatOccupantMap = new Map<RoomSeatId, RoomPresence>();
  for (const p of presences) {
    if (p.seatId) {
      seatOccupantMap.set(p.seatId, p);
    }
  }

  const myPresence = currentUserId
    ? presences.find((p) => p.userId === currentUserId)
    : undefined;
  const mySeatId = myPresence?.seatId ?? null;
  const syncedActivity = myPresence?.activity ?? '';
  const syncedIcon: ActivityIcon = myPresence?.activityIcon ?? 'sparkles';
  const syncSignature = `${syncedActivity}::${syncedIcon}`;

  // Track user draft against server-synced signature without synchronous setState in useEffect
  const [composerState, setComposerState] = useState<{
    baseSignature: string;
    draftText: string;
    selectedIcon: ActivityIcon;
    iconPickerOpen: boolean;
  }>({
    baseSignature: syncSignature,
    draftText: syncedActivity,
    selectedIcon: syncedIcon,
    iconPickerOpen: false,
  });

  const isSyncedBase = composerState.baseSignature === syncSignature;
  const draftText = isSyncedBase ? composerState.draftText : syncedActivity;
  const selectedIcon = isSyncedBase ? composerState.selectedIcon : syncedIcon;
  const iconPickerOpen = isSyncedBase ? composerState.iconPickerOpen : false;

  const trimmedDraft = draftText.replace(/\s{2,}/g, ' ').trim();
  const isDirty =
    trimmedDraft !== syncedActivity ||
    (trimmedDraft.length > 0 && selectedIcon !== syncedIcon);

  const seatedCount = seatOccupantMap.size;

  const handleBroadcastSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (trimmedDraft.length === 0) {
      onUpdateActivity(null, null);
      setComposerState({
        baseSignature: syncSignature,
        draftText: '',
        selectedIcon: 'sparkles',
        iconPickerOpen: false,
      });
      return;
    }
    onUpdateActivity(trimmedDraft, selectedIcon);
    setComposerState((prev) => ({ ...prev, iconPickerOpen: false }));
  };

  const handleClearActivity = () => {
    setComposerState({
      baseSignature: syncSignature,
      draftText: '',
      selectedIcon: 'sparkles',
      iconPickerOpen: false,
    });
    if (syncedActivity) {
      onUpdateActivity(null, null);
    }
  };

  const handleQuickSparkClick = (label: string, icon: ActivityIcon) => {
    if (syncedActivity === label && syncedIcon === icon) {
      handleClearActivity();
      return;
    }
    setComposerState({
      baseSignature: syncSignature,
      draftText: label,
      selectedIcon: icon,
      iconPickerOpen: false,
    });
    onUpdateActivity(label, icon);
  };

  const renderSeat = (seatId: RoomSeatId, seatLabel: string, acousticHint: string) => {
    const occupant = seatOccupantMap.get(seatId);
    return (
      <SeatSlotButton
        key={seatId}
        seatId={seatId}
        seatLabel={seatLabel}
        acousticHint={acousticHint}
        occupant={occupant}
        isMine={Boolean(currentUserId && occupant?.userId === currentUserId)}
        onSelectSeat={onSelectSeat}
      />
    );
  };

  return (
    <div className="space-y-4">
      {/* Area 1 — Live Vibe Composer (Custom Activity Text + Monochrome Icon Picker) */}
      <div className="space-y-2.5">
        <form
          onSubmit={handleBroadcastSubmit}
          className="relative flex items-center gap-2 rounded-2xl border border-white/[0.1] bg-white/[0.04] px-2.5 py-2 transition-all focus-within:border-white/25 focus-within:bg-white/[0.06]"
        >
          {/* Left: Luminous Monochrome Icon Selector */}
          <button
            type="button"
            onClick={() =>
              setComposerState({
                baseSignature: syncSignature,
                draftText,
                selectedIcon,
                iconPickerOpen: !iconPickerOpen,
              })
            }
            title="Chọn biểu tượng trạng thái"
            aria-label="Chọn biểu tượng trạng thái"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/[0.08] text-white ring-1 ring-white/20 shadow-[0_0_16px_rgba(255,255,255,0.1)] transition-all hover:bg-white/[0.15] cursor-pointer"
          >
            <ActivityIconGlyph icon={selectedIcon} className="h-4 w-4 stroke-[1.8]" />
          </button>

          {/* Floating Monochrome 8-Icon Bar */}
          {iconPickerOpen && (
            <div className="absolute left-2 top-full z-30 mt-2 flex items-center gap-1 rounded-full border border-white/15 bg-[#0c0d14]/95 p-1.5 shadow-[0_16px_40px_rgba(0,0,0,0.75)] backdrop-blur-2xl">
              {ACTIVITY_ICON_CHOICES.map((choice) => {
                const active = selectedIcon === choice.icon;
                return (
                  <button
                    key={choice.icon}
                    type="button"
                    title={choice.label}
                    aria-label={choice.label}
                    onClick={() => {
                      setComposerState({
                        baseSignature: syncSignature,
                        draftText,
                        selectedIcon: choice.icon,
                        iconPickerOpen: false,
                      });
                      if (trimmedDraft.length > 0 && trimmedDraft === syncedActivity) {
                        onUpdateActivity(trimmedDraft, choice.icon);
                      }
                    }}
                    className={cn(
                      'relative flex h-7 w-7 items-center justify-center rounded-full transition-all cursor-pointer',
                      active
                        ? 'bg-white/[0.18] text-white'
                        : 'text-white/55 hover:bg-white/[0.08] hover:text-white',
                    )}
                  >
                    <ActivityIconGlyph icon={choice.icon} className="h-3.5 w-3.5" />
                    {active && (
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute bottom-0.5 left-1/2 h-[3px] w-[3px] -translate-x-1/2 rounded-full bg-white shadow-[0_0_6px_white]"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {/* Middle: Free-form Custom Vibe Input */}
          <input
            type="text"
            value={draftText}
            maxLength={MAX_ACTIVITY_LENGTH}
            onChange={(e) =>
              setComposerState({
                baseSignature: syncSignature,
                draftText: e.target.value,
                selectedIcon,
                iconPickerOpen,
              })
            }
            placeholder="Bạn đang làm gì hoặc nghĩ gì lúc này?..."
            aria-label="Nhập dòng trạng thái hoạt động tùy ý"
            className="min-w-0 flex-1 bg-transparent px-1 text-base sm:text-sm text-white placeholder:text-white/35 focus:outline-none"
          />

          {/* Right: Char Counter + Clear + Broadcast / Synced Indicator */}
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="hidden sm:inline font-mono tabular-nums text-[10px] text-white/35">
              {draftText.length}/{MAX_ACTIVITY_LENGTH}
            </span>

            {(draftText.length > 0 || Boolean(syncedActivity)) && (
              <button
                type="button"
                onClick={handleClearActivity}
                title="Xóa trạng thái"
                aria-label="Xóa trạng thái"
                className="flex h-7 w-7 items-center justify-center rounded-full text-white/45 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}

            {isDirty && trimmedDraft.length > 0 ? (
              <button
                type="submit"
                className="inline-flex h-8 items-center gap-1.5 rounded-full bg-white px-3.5 text-xs font-semibold text-zinc-950 shadow-[0_0_16px_rgba(255,255,255,0.25)] transition-all hover:bg-zinc-200 cursor-pointer"
              >
                <Send className="h-3 w-3" />
                <span>Phát sóng</span>
              </button>
            ) : syncedActivity ? (
              <span className="inline-flex h-7 items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.06] px-2.5 text-[11px] font-medium text-white/80">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.8)]" />
                <span className="hidden sm:inline">Đang hiển thị</span>
              </span>
            ) : null}
          </div>
        </form>

        {/* Quick Sparks Strip (Single Clean Non-Wrapping Row) */}
        <div className="scrollbar-none flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <span className="shrink-0 text-[10.5px] font-medium text-white/35 pr-1">
            Gợi ý nhanh:
          </span>
          {QUICK_VIBE_SPARKS.map((spark) => {
            const active = syncedActivity === spark.label && syncedIcon === spark.icon;
            return (
              <button
                key={spark.label}
                type="button"
                onClick={() => handleQuickSparkClick(spark.label, spark.icon)}
                className={cn(
                  'inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] transition-all cursor-pointer',
                  active
                    ? 'border-white/30 bg-white/[0.14] text-white shadow-sm'
                    : 'border-white/[0.07] bg-white/[0.03] text-white/60 hover:bg-white/[0.09] hover:text-white',
                )}
              >
                <ActivityIconGlyph icon={spark.icon} className="h-3 w-3 opacity-80" />
                <span>{spark.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Area 2 — Architectural 4-Zone Floorplan */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-[1fr_1.35fr_1fr]">
        {/* Left Zone: Rainy Window */}
        <div className="relative flex flex-col justify-between overflow-hidden rounded-2xl border border-white/[0.09] bg-white/[0.025] p-3.5 space-y-3">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -left-8 -top-8 h-32 w-32 rounded-full bg-sky-400/20 blur-2xl"
          />
          <div className="relative z-10 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-semibold text-sky-100/95">
                <CloudRain className="h-3.5 w-3.5 text-sky-300/90" />
                Cửa sổ mưa
              </span>
              <span className="whitespace-nowrap font-mono text-[10px] text-sky-200/55">
                L -55%
              </span>
            </div>
            <p className="text-[11px] leading-relaxed text-white/45">
              Tiếng mưa &amp; gió đêm rõ bên tai trái, lò sưởi dịu phía xa
            </p>
          </div>

          <div className="relative z-10 space-y-2">
            {renderSeat('window-1', 'Cửa sổ 01', 'Âm mưa rõ tai trái')}
            {renderSeat('window-2', 'Cửa sổ 02', 'Sát hiên mưa & gió')}
          </div>
        </div>

        {/* Center Column: Cafe Counter (Top) + Long Focus Table (Bottom) */}
        <div className="flex flex-col gap-3">
          {/* Top Zone: Cafe Counter */}
          <div className="relative overflow-hidden rounded-2xl border border-white/[0.09] bg-white/[0.025] p-3.5 space-y-2.5">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-1/2 -top-10 h-28 w-44 -translate-x-1/2 rounded-full bg-amber-400/20 blur-2xl"
            />
            <div className="relative z-10 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-semibold text-amber-100/95">
                <Coffee className="h-3.5 w-3.5 text-amber-200/90" />
                Quầy cà phê
              </span>
              <span className="whitespace-nowrap font-mono text-[10px] text-amber-200/55">
                Gần · Tâm
              </span>
            </div>
            <div className="relative z-10 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {renderSeat('cafe-1', 'Quầy Bar 01', 'Âm pha chế ấm')}
              {renderSeat('cafe-2', 'Quầy Bar 02', 'Sát quầy cà phê')}
            </div>
          </div>

          {/* Center Zone: Long Focus Table */}
          <div className="relative flex-1 overflow-hidden rounded-2xl border border-white/[0.09] bg-white/[0.025] p-3.5 space-y-2.5">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-12 -bottom-10 h-24 rounded-full bg-white/10 blur-2xl opacity-25"
            />
            <div className="relative z-10 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-semibold text-zinc-100">
                <Laptop className="h-3.5 w-3.5 text-zinc-300" />
                Bàn tập trung
              </span>
              <span className="whitespace-nowrap font-mono text-[10px] text-white/45">
                Stereo
              </span>
            </div>
            <div className="relative z-10 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {renderSeat('center-1', 'Bàn giữa 01', 'Cân bằng hai tai')}
              {renderSeat('center-2', 'Bàn giữa 02', 'Tâm phòng yên tĩnh')}
            </div>
          </div>
        </div>

        {/* Right Zone: Cozy Fireplace */}
        <div className="relative flex flex-col justify-between overflow-hidden rounded-2xl border border-white/[0.09] bg-white/[0.025] p-3.5 space-y-3">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-8 -top-8 h-32 w-32 rounded-full bg-orange-400/20 blur-2xl"
          />
          <div className="relative z-10 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-semibold text-orange-100/95">
                <Flame className="h-3.5 w-3.5 text-orange-300/90" />
                Góc lò sưởi
              </span>
              <span className="whitespace-nowrap font-mono text-[10px] text-orange-200/55">
                R +55%
              </span>
            </div>
            <p className="text-[11px] leading-relaxed text-white/45">
              Lửa củi tí tách ấm bên tai phải, tiếng mưa dịu ngoài hiên
            </p>
          </div>

          <div className="relative z-10 space-y-2">
            {renderSeat('fireplace-1', 'Lò sưởi 01', 'Lửa ấm tai phải')}
            {renderSeat('fireplace-2', 'Lò sưởi 02', 'Sofa cạnh bếp lửa')}
          </div>
        </div>
      </div>

      {/* Footer Spatial Headphone Hint & Stand Up Action */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-white/50">
        <div className="flex items-center gap-1.5">
          <Headphones className="h-3.5 w-3.5 text-white/60 shrink-0" />
          <span>
            Đeo tai nghe và bật <strong className="font-medium text-white/80">Ambient Mixer</strong>{' '}
            để cảm nhận âm thanh 3D theo chỗ ngồi ({seatedCount}/8 ghế đang ngồi).
          </span>
        </div>

        {mySeatId ? (
          <button
            type="button"
            onClick={() => onSelectSeat(null)}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3 py-1 text-[11px] font-medium text-white/85 hover:bg-white/12 hover:text-white transition-colors cursor-pointer"
          >
            <LogOut className="h-3 w-3" />
            Đứng dậy ({getSeatZoneLabel(mySeatId)})
          </button>
        ) : (
          <span className="inline-flex items-center gap-1 text-white/40">
            <Sparkles className="h-3 w-3" />
            Đang đứng tự do (âm trường cân bằng)
          </span>
        )}
      </div>
    </div>
  );
}
