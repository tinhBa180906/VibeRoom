import {
  CloudRain,
  Coffee,
  Flame,
  Headphones,
  Laptop,
  LogOut,
  Sparkles,
} from 'lucide-react';
import { Avatar } from '@/components/ui';
import { cn } from '@/lib/utils';
import {
  ACTIVITY_OPTIONS,
  ActivityStatus,
  getActivityBadgeMeta,
  getSeatZoneLabel,
  RoomPresence,
  RoomSeatId,
} from '@/stores/roomStore';

export interface SeatMapPanelProps {
  presences: RoomPresence[];
  currentUserId?: string;
  onSelectSeat: (seatId: RoomSeatId | null) => void;
  onSelectActivity: (activity: ActivityStatus | null) => void;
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
  const activityMeta = getActivityBadgeMeta(occupant?.activity);

  return (
    <button
      type="button"
      disabled={occupiedByOther}
      onClick={() => onSelectSeat(isMine ? null : seatId)}
      title={
        isMine
          ? 'Ghế của bạn — Bấm để đứng dậy'
          : occupiedByOther
            ? `@${occupant?.username} đang ngồi ghế này`
            : `${seatLabel} • ${acousticHint}`
      }
      className={cn(
        'group/seat relative flex w-full items-center gap-2.5 rounded-xl p-2.5 text-left transition-all duration-200',
        !occupant &&
          'border border-dashed border-white/15 bg-white/[0.02] hover:border-white/40 hover:bg-white/[0.06] cursor-pointer',
        occupiedByOther &&
          'border border-white/12 bg-white/[0.045] opacity-90 cursor-not-allowed',
        isMine &&
          'border border-white/70 bg-white/[0.11] ring-1 ring-white/30 shadow-[0_0_24px_rgba(255,255,255,0.12)] cursor-pointer',
      )}
    >
      {occupant ? (
        <>
          <div className="relative shrink-0">
            <Avatar
              src={occupant.avatarUrl ?? undefined}
              name={occupant.username}
              size="sm"
              status="online"
            />
            {isMine && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -inset-1 rounded-full border border-white/45 animate-ping opacity-40"
              />
            )}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-xs font-semibold text-white">
                @{occupant.username}
              </span>
              {isMine && (
                <span className="rounded-full bg-white px-1.5 py-0 text-[9px] font-semibold text-zinc-950 shrink-0">
                  Bạn
                </span>
              )}
            </div>
            <p className="mt-0.5 truncate text-[11px] text-white/55">
              {activityMeta
                ? `${activityMeta.emoji} ${activityMeta.label}`
                : isMine
                  ? 'Chạm lại để đứng dậy'
                  : seatLabel}
            </p>
          </div>
        </>
      ) : (
        <div className="min-w-0 flex-1 space-y-0.5 py-0.5">
          <div className="flex items-center justify-between gap-1">
            <span className="text-xs font-medium text-white/75 group-hover/seat:text-white transition-colors">
              {seatLabel}
            </span>
            <span className="text-[10px] text-white/35 group-hover/seat:text-white/70 transition-colors">
              Trống
            </span>
          </div>
          <p className="truncate text-[10px] text-white/40 group-hover/seat:text-white/65 transition-colors">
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
  onSelectActivity,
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
  const myActivity = myPresence?.activity ?? null;
  const seatedCount = seatOccupantMap.size;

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
      {/* Quick Activity Status Selector */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3">
        <div className="space-y-0.5">
          <span className="text-xs font-medium text-white/85">Trạng thái hoạt động của bạn</span>
          <p className="text-[11px] text-white/45">
            Hiển thị trực tiếp cùng chỗ ngồi cho mọi người trong phòng
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {ACTIVITY_OPTIONS.map((opt) => {
            const active = myActivity === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => onSelectActivity(active ? null : opt.value)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-all cursor-pointer',
                  active
                    ? 'border-white bg-white text-zinc-950 shadow-sm'
                    : 'border-white/10 bg-white/[0.04] text-white/70 hover:bg-white/[0.09] hover:text-white',
                )}
              >
                <span>{opt.emoji}</span>
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Architectural 4-Zone Floorplan */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-[1fr_1.2fr_1fr]">
        {/* Left Zone: Rainy Window */}
        <div className="flex flex-col justify-between rounded-2xl border border-sky-400/15 bg-gradient-to-br from-sky-500/[0.09] via-white/[0.02] to-transparent p-3.5 space-y-3">
          <div className="space-y-1">
            <div className="flex items-center justify-between text-sky-200/90">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                <CloudRain className="h-3.5 w-3.5 text-sky-300" />
                Cửa sổ mưa
              </span>
              <span className="font-mono text-[10px] text-sky-200/60">L -55%</span>
            </div>
            <p className="text-[11px] text-white/45">
              Tiếng mưa &amp; gió đêm rõ bên tai trái, lò sưởi ấm dịu phía xa
            </p>
          </div>

          <div className="space-y-2">
            {renderSeat('window-1', 'Ghế cửa sổ 01', 'Mưa rõ bên tai trái')}
            {renderSeat('window-2', 'Ghế cửa sổ 02', 'Mưa & gió gần bên trái')}
          </div>
        </div>

        {/* Center Column: Cafe Counter (Top) + Long Focus Table (Bottom) */}
        <div className="flex flex-col gap-3">
          {/* Top Zone: Cafe Counter */}
          <div className="rounded-2xl border border-amber-300/15 bg-gradient-to-b from-amber-500/[0.08] via-white/[0.02] to-transparent p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-100/90">
                <Coffee className="h-3.5 w-3.5 text-amber-300" />
                Quầy cà phê
              </span>
              <span className="font-mono text-[10px] text-amber-200/60">Gần • Trung tâm</span>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-1 lg:grid-cols-2">
              {renderSeat('cafe-1', 'Quầy Bar 01', 'Âm quán cà phê rõ & ấm')}
              {renderSeat('cafe-2', 'Quầy Bar 02', 'Gần quầy pha chế')}
            </div>
          </div>

          {/* Center Zone: Long Focus Table */}
          <div className="flex-1 rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-100">
                <Laptop className="h-3.5 w-3.5 text-zinc-300" />
                Bàn tập trung dài
              </span>
              <span className="font-mono text-[10px] text-white/45">Stereo cân bằng</span>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-1 lg:grid-cols-2">
              {renderSeat('center-1', 'Bàn giữa 01', 'Âm trường cân bằng 2 tai')}
              {renderSeat('center-2', 'Bàn giữa 02', 'Không gian yên tĩnh giữa phòng')}
            </div>
          </div>
        </div>

        {/* Right Zone: Cozy Fireplace */}
        <div className="flex flex-col justify-between rounded-2xl border border-orange-400/15 bg-gradient-to-bl from-orange-500/[0.09] via-white/[0.02] to-transparent p-3.5 space-y-3">
          <div className="space-y-1">
            <div className="flex items-center justify-between text-orange-100/90">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                <Flame className="h-3.5 w-3.5 text-orange-300" />
                Góc lò sưởi
              </span>
              <span className="font-mono text-[10px] text-orange-200/60">R +55%</span>
            </div>
            <p className="text-[11px] text-white/45">
              Lửa củi tí tách ấm bên tai phải, tiếng mưa dịu xa ngoài hiên
            </p>
          </div>

          <div className="space-y-2">
            {renderSeat('fireplace-1', 'Ghế sưởi 01', 'Lửa ấm rõ bên tai phải')}
            {renderSeat('fireplace-2', 'Ghế sưởi 02', 'Góc sofa cạnh lò sưởi')}
          </div>
        </div>
      </div>

      {/* Footer Spatial Headphone Hint & Stand Up Action */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-white/50">
        <div className="flex items-center gap-1.5">
          <Headphones className="h-3.5 w-3.5 text-white/60 shrink-0" />
          <span>
            Đeo tai nghe và bật <strong className="font-medium text-white/80">Ambient Mixer</strong>{' '}
            để cảm nhận âm thanh dịch chuyển mượt theo chỗ ngồi ({seatedCount}/8 ghế đang có người).
          </span>
        </div>

        {mySeatId && (
          <button
            type="button"
            onClick={() => onSelectSeat(null)}
            className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/[0.06] px-2.5 py-1 text-[11px] font-medium text-white/80 hover:bg-white/12 hover:text-white transition-colors cursor-pointer"
          >
            <LogOut className="h-3 w-3" />
            Đứng dậy ({getSeatZoneLabel(mySeatId)})
          </button>
        )}

        {!mySeatId && (
          <span className="inline-flex items-center gap-1 text-white/40">
            <Sparkles className="h-3 w-3" />
            Đang đứng tự do (âm thanh cân bằng)
          </span>
        )}
      </div>
    </div>
  );
}
