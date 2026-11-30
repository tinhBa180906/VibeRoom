import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { AlertCircle, CheckCircle2, Flag, Loader2 } from 'lucide-react';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Textarea,
} from '@/components/ui';
import { cn } from '@/lib/utils';
import { getApiErrorMessage } from '@/services/api';
import { reportService, ReportTargetType } from '@/services/report.service';

export interface ReportModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  targetType: ReportTargetType;
  targetId: string;
  targetLabel: string;
}

const PRESET_REASONS = [
  'Spam tin nhắn hoặc link quảng cáo',
  'Ngôn từ xúc phạm / không phù hợp',
  'Nội dung âm thanh / hình ảnh vi phạm',
  'Khác',
];

export function ReportModal({
  open,
  onOpenChange,
  targetType,
  targetId,
  targetLabel,
}: ReportModalProps) {
  const [selectedPreset, setSelectedPreset] = useState(PRESET_REASONS[0]);
  const [detail, setDetail] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const mutation = useMutation({
    mutationFn: () => {
      const combinedReason =
        selectedPreset === 'Khác'
          ? detail.trim()
          : detail.trim()
            ? `${selectedPreset}: ${detail.trim()}`
            : selectedPreset;
      return reportService.createReport({
        targetType,
        targetId,
        reason: combinedReason,
      });
    },
    onSuccess: () => {
      setSubmitted(true);
      setTimeout(() => {
        setSubmitted(false);
        setDetail('');
        onOpenChange(false);
      }, 1200);
    },
  });

  const handleClose = () => {
    mutation.reset();
    setSubmitted(false);
    onOpenChange(false);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    mutation.mutate();
  };

  return (
    <Dialog open={open} onOpenChange={(next) => (!next ? handleClose() : onOpenChange(true))}>
      <DialogContent onClose={handleClose}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Flag className="h-5 w-5 text-danger" />
            Báo cáo {targetType === 'ROOM' ? 'phòng nghe nhạc' : 'thành viên'}
          </DialogTitle>
          <DialogDescription>
            Đối tượng: <span className="text-text-primary font-medium">{targetLabel}</span>
          </DialogDescription>
        </DialogHeader>

        {submitted ? (
          <div className="py-6 text-center space-y-2">
            <CheckCircle2 className="mx-auto h-10 w-10 text-success" />
            <p className="text-sm font-medium text-text-primary">
              Đã gửi báo cáo thành công!
            </p>
            <p className="text-xs text-text-muted">
              Cảm ơn bạn đã giúp giữ cộng đồng VibeRoom trong sạch.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {mutation.isError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-danger/40 bg-danger/10 p-3 text-xs text-danger"
              >
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{getApiErrorMessage(mutation.error)}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-text-secondary">Chọn lý do chính</span>
              <div className="flex flex-wrap gap-1.5">
                {PRESET_REASONS.map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setSelectedPreset(item)}
                    className={cn(
                      'rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer',
                      selectedPreset === item
                        ? 'bg-danger/15 border-danger/50 text-danger'
                        : 'bg-surface-elevated border-border text-text-muted hover:text-text-primary',
                    )}
                  >
                    {item}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="report-detail" className="block text-xs font-medium text-text-secondary">
                Mô tả chi tiết {selectedPreset === 'Khác' ? '(bắt buộc, tối thiểu 10 ký tự)' : '(tùy chọn)'}
              </label>
              <Textarea
                id="report-detail"
                value={detail}
                onChange={(e) => setDetail(e.target.value)}
                required={selectedPreset === 'Khác'}
                minLength={selectedPreset === 'Khác' ? 10 : undefined}
                maxLength={400}
                placeholder="Cung cấp thêm thông tin để quản trị viên xem xét nhanh hơn..."
              />
            </div>

            <DialogFooter>
              <Button variant="ghost" onClick={handleClose}>
                Hủy
              </Button>
              <Button type="submit" variant="danger" disabled={mutation.isPending}>
                {mutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                Gửi báo cáo
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
